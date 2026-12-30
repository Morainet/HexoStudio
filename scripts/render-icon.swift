import AppKit

// Render the vector at an explicit pixel size, independent of the screen scale.
let args = CommandLine.arguments
guard let image = NSImage(contentsOfFile: args[1]), let size = Int(args[2]),
      let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
      let context = NSGraphicsContext(bitmapImageRep: bitmap) else { fatalError("Cannot load icon") }
NSGraphicsContext.current = context
let inset = CGFloat(Int(args[4])!)
image.draw(in: NSRect(x: 0, y: 0, width: size, height: size).insetBy(dx: inset, dy: inset))
context.flushGraphics()
try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[3]))
