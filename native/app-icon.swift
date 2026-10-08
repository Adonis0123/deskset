// Prints the icon of the app with the given bundle id as a PNG of the given size (in pixels) to stdout, or with
// `path` instead of a size, where the app is installed. Exits 1 without output when no app has that bundle id.
// Needs no permission.
// Usage: app-icon <bundle id> <size> | app-icon <bundle id> path
import Cocoa

let args = CommandLine.arguments
guard args.count == 3, let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: args[1]) else { exit(1) }
if args[2] == "path" {
  FileHandle.standardOutput.write(url.path.data(using: .utf8)!)
  exit(0)
}
guard let size = Int(args[2]), size >= 16, size <= 1024 else { exit(1) }

let icon = NSWorkspace.shared.icon(forFile: url.path)
guard let rep = NSBitmapImageRep(
  bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4,
  hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)
else { exit(1) }
rep.size = NSSize(width: size, height: size)
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
icon.draw(in: NSRect(x: 0, y: 0, width: size, height: size), from: .zero, operation: .copy, fraction: 1)
NSGraphicsContext.restoreGraphicsState()
guard let png = rep.representation(using: .png, properties: [:]) else { exit(1) }
FileHandle.standardOutput.write(png)
