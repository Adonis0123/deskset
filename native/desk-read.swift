// Prints the desk as JSON: every Display, its Desktops in Mission Control order, and the windows on each
// (in front-to-back order). With `--daemon`, reads one command per line on stdin (`read` or `quit`) and prints
// one compact JSON line per read, avoiding repeated Swift/Cocoa startup costs (ADR-0006).
// Reading needs no Accessibility permission. Window titles are empty unless the calling process has
// Screen Recording permission; deskset does not rely on them.
// CGSCopyManagedDisplaySpaces, CGSCopySpacesForWindows and CGSWindowIsOrderedIn are private but read-only, and
// still work on macOS 27.
import Cocoa

typealias CGSConnection = Int32
@_silgen_name("_CGSDefaultConnection") func _CGSDefaultConnection() -> CGSConnection
@_silgen_name("CGSCopyManagedDisplaySpaces") func CGSCopyManagedDisplaySpaces(_ cid: CGSConnection) -> CFArray
@_silgen_name("CGSCopySpacesForWindows") func CGSCopySpacesForWindows(_ cid: CGSConnection, _ mask: Int32, _ wids: CFArray) -> CFArray
@_silgen_name("CGSWindowIsOrderedIn") func CGSWindowIsOrderedIn(_ cid: CGSConnection, _ wid: Int32, _ out: UnsafeMutablePointer<Bool>) -> Int32

let cid = _CGSDefaultConnection()

// A Display's UUID, or nil when it was unplugged while this runs; such a Display is left out.
func displayUUID(_ number: CGDirectDisplayID) -> String? {
  guard let ref = CGDisplayCreateUUIDFromDisplayID(number),
    let uuid = CFUUIDCreateString(nil, ref.takeRetainedValue())
  else { return nil }
  return uuid as String
}

struct Found {
  let id: Int
  let bundle: String
  let name: String
  let title: String
  let rect: CGRect
  let orderedIn: Bool
}

func readDeskJSON(pumpRunLoop: Bool) -> Data {
  if pumpRunLoop {
    // Drain pending display and NSWorkspace.runningApplications notifications in daemon mode (bounded so a busy
    // source never stalls a read).
    for _ in 0..<50 {
      if CFRunLoopRunInMode(.defaultMode, 0, true) != .handledSource { break }
    }
  }

  // Frames are CGDisplayBounds: global points, origin at the top left of the main display, y going down, the same
  // arrangement System Settings > Displays shows.
  var screens: [String: (name: String, builtIn: Bool, frame: CGRect)] = [:]
  for screen in NSScreen.screens {
    guard let number = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? UInt32,
      let uuid = displayUUID(number)
    else { continue }
    screens[uuid] = (screen.localizedName, CGDisplayIsBuiltin(number) != 0, CGDisplayBounds(number))
  }

  // User Desktops have type 0; fullscreen-app Spaces (type 4) are not Desktops.
  var spaceOwner: [Int: (display: String, index: Int)] = [:]
  var displays: [[String: Any]] = []
  for entry in CGSCopyManagedDisplaySpaces(cid) as? [[String: Any]] ?? [] {
    var uuid = entry["Display Identifier"] as? String ?? ""
    // With a single display macOS reports "Main" instead of the UUID.
    if uuid == "Main" {
      guard let main = displayUUID(CGMainDisplayID()) else { continue }
      uuid = main
    }
    let current = (entry["Current Space"] as? [String: Any])?["ManagedSpaceID"] as? Int ?? 0
    var desktops: [[String: Any]] = []
    for space in entry["Spaces"] as? [[String: Any]] ?? [] {
      guard (space["type"] as? Int) == 0, let id = space["ManagedSpaceID"] as? Int else { continue }
      spaceOwner[id] = (uuid, desktops.count)
      desktops.append(["spaceId": id, "windows": [[String: Any]]()])
    }
    let info = screens[uuid]
    var display: [String: Any] = [
      "uuid": uuid, "name": info?.name ?? uuid, "builtIn": info?.builtIn ?? false,
      "currentSpaceId": current, "desktops": desktops,
    ]
    if let f = info?.frame {
      display["frame"] = [
        "x": Int(f.origin.x), "y": Int(f.origin.y), "width": Int(f.width), "height": Int(f.height),
      ]
    }
    displays.append(display)
  }

  // Every window on each Desktop, grouped by space id.
  var bySpace: [Int: [Found]] = [:]
  var all: [Found] = []
  // Only look up owners that survive the window filters. A per-pid lookup can return nil for a running
  // app, so fall back to the workspace list at most once per read. Pids can be reused between reads.
  var owners: [Int32: (bundle: String, name: String)] = [:]
  lazy var running = Dictionary(
    NSWorkspace.shared.runningApplications.map { ($0.processIdentifier, $0) }, uniquingKeysWith: { first, _ in first })
  func owner(_ pid: Int32) -> (bundle: String, name: String)? {
    if let cached = owners[pid] { return cached }
    guard let app = NSRunningApplication(processIdentifier: pid) ?? running[pid],
      app.activationPolicy == .regular, let bundle = app.bundleIdentifier
    else { return nil }
    let result = (bundle, app.localizedName ?? bundle)
    owners[pid] = result
    return result
  }
  let windows = CGWindowListCopyWindowInfo([.optionAll, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  for window in windows {
    guard (window[kCGWindowLayer as String] as? Int) == 0,
      let id = window[kCGWindowNumber as String] as? Int,
      let pid = window[kCGWindowOwnerPID as String] as? Int32
    else { continue }
    // Cheap bounds/alpha checks first so tiny helper windows skip app lookup and WindowServer IPC.
    let bounds = window[kCGWindowBounds as String] as? [String: CGFloat] ?? [:]
    let rect = CGRect(x: bounds["X"] ?? 0, y: bounds["Y"] ?? 0, width: bounds["Width"] ?? 0, height: bounds["Height"] ?? 0)
    if rect.width < 120 || rect.height < 80 { continue }
    if (window[kCGWindowAlpha as String] as? Double ?? 1) == 0 { continue }
    guard let (bundle, appName) = owner(pid) else { continue }
    // A window on another Desktop is ordered in; a hidden one (a popup not shown now) is not. Unknown counts as in.
    var orderedIn = true
    if CGSWindowIsOrderedIn(cid, Int32(id), &orderedIn) != 0 { orderedIn = true }
    let found = Found(
      id: id, bundle: bundle, name: appName,
      title: window[kCGWindowName as String] as? String ?? "", rect: rect, orderedIn: orderedIn)
    all.append(found)
    for space in CGSCopySpacesForWindows(cid, 7, [id] as CFArray) as? [Int] ?? [] where spaceOwner[space] != nil {
      bySpace[space, default: []].append(found)
    }
  }

  // Popups that live in separate windows: a window with 80% or more of its area inside a larger window of the same
  // app on the same Desktop is not counted. The rule is needed for browsers (Chrome keeps address-bar suggestions
  // and side panels as such windows, which would otherwise read as extra browser windows), and it applies to every
  // app, because a real window of the same app lying almost entirely inside another on one Desktop is rare and
  // counting it is the worse mistake: a Placement would look satisfied by a popup.
  // A hidden popup can stay on the Desktop its window was on after that window went to another Desktop, so a window
  // that is not ordered in is compared with the app's ordered-in windows on every Desktop (frames are global, so
  // only Desktops of the same Display can contain it). A minimized window lying inside another is then not counted
  // either, and Apply opens the app again, which shows it.
  func isPopup(_ w: Found, among list: [Found]) -> Bool {
    let area = w.rect.width * w.rect.height
    let candidates = w.orderedIn ? list : list + all.filter { $0.orderedIn }
    return candidates.contains { other in
      guard other.id != w.id, other.bundle == w.bundle,
        other.rect.width * other.rect.height > area
      else { return false }
      let overlap = other.rect.intersection(w.rect)
      return !overlap.isNull && overlap.width * overlap.height >= 0.8 * area
    }
  }

  for (space, list) in bySpace {
    guard let owner = spaceOwner[space],
      let d = displays.firstIndex(where: { ($0["uuid"] as? String) == owner.display })
    else { continue }
    var desktops = displays[d]["desktops"] as! [[String: Any]]
    desktops[owner.index]["windows"] = list.filter { !isPopup($0, among: list) }.map {
      ["id": $0.id, "app": $0.bundle, "appName": $0.name, "title": $0.title] as [String: Any]
    }
    displays[d]["desktops"] = desktops
  }

  return try! JSONSerialization.data(withJSONObject: ["displays": displays], options: [.sortedKeys])
}

let newline = Data([0x0A])
if CommandLine.arguments.contains("--daemon") {
  while let line = readLine(strippingNewline: true) {
    let cmd = line.trimmingCharacters(in: .whitespacesAndNewlines)
    if cmd == "quit" { break }
    autoreleasepool {
      var out = readDeskJSON(pumpRunLoop: true)
      out.append(newline)
      FileHandle.standardOutput.write(out)
    }
  }
} else {
  FileHandle.standardOutput.write(readDeskJSON(pumpRunLoop: false))
}
