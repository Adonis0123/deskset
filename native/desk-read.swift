// Prints the desk as JSON: every Display, its Desktops in Mission Control order, and the windows on each
// (in front-to-back order). With `--daemon`, reads one command per line on stdin (`read` or `quit`) and prints
// one compact JSON line per read, avoiding repeated Swift/Cocoa startup costs (ADR-0006).
// Reading needs no Accessibility permission. Window titles are empty unless the calling process has
// Screen Recording permission; deskset does not rely on them.
// CGSCopyManagedDisplaySpaces, CGSCopySpacesForWindows and CGSWindowIsOrderedIn are private but read-only, and
// still work on macOS 27. Which windows count is decided in src/core/desk-windows.ts; this only reports facts.
import Cocoa

typealias CGSConnection = Int32
@_silgen_name("_CGSDefaultConnection") func _CGSDefaultConnection() -> CGSConnection
@_silgen_name("CGSCopyManagedDisplaySpaces") func CGSCopyManagedDisplaySpaces(_ cid: CGSConnection) -> CFArray
@_silgen_name("CGSCopySpacesForWindows") func CGSCopySpacesForWindows(_ cid: CGSConnection, _ mask: Int32, _ wids: CFArray) -> CFArray
@_silgen_name("CGSWindowIsOrderedIn") func CGSWindowIsOrderedIn(_ cid: CGSConnection, _ wid: Int32, _ out: UnsafeMutablePointer<Bool>) -> Int32

let cid = _CGSDefaultConnection()

// SkyLight's window query (ADR-0008). Looked up at run time, so a macOS without it only loses `facts`.
struct WindowQuery {
  typealias Query = @convention(c) (CGSConnection, CFArray, Int32) -> Unmanaged<CFTypeRef>?
  typealias Copy = @convention(c) (CFTypeRef) -> Unmanaged<CFTypeRef>?
  typealias Advance = @convention(c) (CFTypeRef) -> Bool
  typealias Get32 = @convention(c) (CFTypeRef) -> UInt32
  typealias Get64 = @convention(c) (CFTypeRef) -> UInt64
  let query: Query, copy: Copy, advance: Advance, id: Get32, parent: Get32, tags: Get64, attributes: Get64

  init?() {
    guard let lib = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY),
      let query = dlsym(lib, "SLSWindowQueryWindows"),
      let copy = dlsym(lib, "SLSWindowQueryResultCopyWindows"),
      let advance = dlsym(lib, "SLSWindowIteratorAdvance"),
      let id = dlsym(lib, "SLSWindowIteratorGetWindowID"),
      let parent = dlsym(lib, "SLSWindowIteratorGetParentID"),
      let tags = dlsym(lib, "SLSWindowIteratorGetTags"),
      let attributes = dlsym(lib, "SLSWindowIteratorGetAttributes")
    else { return nil }
    self.query = unsafeBitCast(query, to: Query.self)
    self.copy = unsafeBitCast(copy, to: Copy.self)
    self.advance = unsafeBitCast(advance, to: Advance.self)
    self.id = unsafeBitCast(id, to: Get32.self)
    self.parent = unsafeBitCast(parent, to: Get32.self)
    self.tags = unsafeBitCast(tags, to: Get64.self)
    self.attributes = unsafeBitCast(attributes, to: Get64.self)
  }

  func facts(_ ids: [Int]) -> [Int: (json: [String: Any], orderedIn: Bool)] {
    guard !ids.isEmpty, let result = query(cid, ids as CFArray, Int32(ids.count))?.takeRetainedValue(),
      let windows = copy(result)?.takeRetainedValue()
    else { return [:] }
    var facts: [Int: (json: [String: Any], orderedIn: Bool)] = [:]
    while advance(windows) {
      let t = tags(windows)
      // Bits measured in docs/verification/2026-12-28-window-facts.md: document, minimized, app hidden.
      facts[Int(id(windows))] = (
        [
          "parent": Int(parent(windows)), "document": t & 0x1 != 0,
          "putAway": t & (0x1000_0000_0000_0000 | 0x80_0000_0000) != 0,
        ], attributes(windows) & 0x2 != 0
      )
    }
    return facts
  }
}

let windowQuery = WindowQuery()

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
  // Shown on no Desktop, so in a full-screen Space.
  var elsewhere: [Found] = []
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
    let spaces = (CGSCopySpacesForWindows(cid, 7, [id] as CFArray) as? [Int] ?? []).filter { spaceOwner[$0] != nil }
    for space in spaces { bySpace[space, default: []].append(found) }
    if spaces.isEmpty && orderedIn { elsewhere.append(found) }
  }

  let facts = windowQuery?.facts(Array(Set(bySpace.values.flatMap { $0.map(\.id) }))) ?? [:]
  func json(_ w: Found) -> [String: Any] {
    // Shown in either answer counts as shown: a window restored between the two calls would otherwise read as
    // neither shown nor minimized, which is what a closed one looks like.
    var out: [String: Any] = [
      "id": w.id, "app": w.bundle, "appName": w.name, "title": w.title,
      "orderedIn": w.orderedIn || facts[w.id]?.orderedIn == true,
      "frame": [
        "x": Int(w.rect.minX), "y": Int(w.rect.minY), "width": Int(w.rect.width), "height": Int(w.rect.height),
      ],
    ]
    if let f = facts[w.id] { out["facts"] = f.json }
    return out
  }
  for (space, list) in bySpace {
    guard let owner = spaceOwner[space],
      let d = displays.firstIndex(where: { ($0["uuid"] as? String) == owner.display })
    else { continue }
    var desktops = displays[d]["desktops"] as! [[String: Any]]
    desktops[owner.index]["windows"] = list.map(json)
    displays[d]["desktops"] = desktops
  }

  return try! JSONSerialization.data(withJSONObject: ["displays": displays, "elsewhere": elsewhere.map(json)], options: [.sortedKeys])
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
