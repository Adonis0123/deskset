// Prints the icon of the app with the given bundle id as a PNG of the given size (in pixels) to stdout, or with
// `path` instead of a size, where the app is installed. With `--daemon`, reads lines on stdin (`path <bundle id>`,
// `icon <bundle id> <size>`, `quit`) and replies with one JSON line per request so repeated icon lookups avoid
// Swift/AppKit startup overhead (ADR-0006). Needs no permission.
// Usage: app-icon <bundle id> <size> | app-icon <bundle id> path | app-icon --daemon
import Cocoa

func renderIconPNG(appPath: String, size: Int) -> Data? {
  let icon = NSWorkspace.shared.icon(forFile: appPath)
  guard let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4,
    hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)
  else { return nil }
  rep.size = NSSize(width: size, height: size)
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  icon.draw(in: NSRect(x: 0, y: 0, width: size, height: size), from: .zero, operation: .copy, fraction: 1)
  NSGraphicsContext.restoreGraphicsState()
  return rep.representation(using: .png, properties: [:])
}

func writeJSONLine(_ obj: [String: Any]) {
  var data = try! JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys])
  data.append(0x0A)
  FileHandle.standardOutput.write(data)
}

let args = CommandLine.arguments
if args.count == 2 && args[1] == "--daemon" {
  while let line = readLine(strippingNewline: true) {
    let parts = line.split(separator: " ", omittingEmptySubsequences: true)
    guard let cmd = parts.first else { continue }
    if cmd == "quit" { break }
    autoreleasepool {
      if cmd == "path", parts.count == 2 {
        let bundleId = String(parts[1])
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId) {
          writeJSONLine(["ok": true, "path": url.path])
        } else {
          writeJSONLine(["ok": false])
        }
      } else if cmd == "icon", parts.count == 3,
                let size = Int(parts[2]), size >= 16, size <= 1024 {
        let bundleId = String(parts[1])
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId),
           let png = renderIconPNG(appPath: url.path, size: size) {
          writeJSONLine(["ok": true, "path": url.path, "png": png.base64EncodedString()])
        } else {
          writeJSONLine(["ok": false])
        }
      } else {
        writeJSONLine(["ok": false])
      }
    }
  }
  exit(0)
}

guard args.count == 3, let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: args[1]) else { exit(1) }
if args[2] == "path" {
  FileHandle.standardOutput.write(url.path.data(using: .utf8)!)
  exit(0)
}
guard let size = Int(args[2]), size >= 16, size <= 1024,
      let png = renderIconPNG(appPath: url.path, size: size)
else { exit(1) }
FileHandle.standardOutput.write(png)
