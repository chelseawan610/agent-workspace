import Foundation
import AVFoundation
import AppKit

let asset = AVURLAsset(url: URL(fileURLWithPath: CommandLine.arguments[1]))
let duration = CMTimeGetSeconds(asset.duration)
let generator = AVAssetImageGenerator(asset: asset)
generator.appliesPreferredTrackTransform = true
let output = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
let seconds = CommandLine.arguments.count > 3 ? CommandLine.arguments.dropFirst(3).compactMap(Double.init) : (0..<12).map { duration * Double($0) / 12 }
print("Duration: \(duration)s")
for (index, second) in seconds.enumerated() {
    let cg = try generator.copyCGImage(at: CMTime(seconds: second, preferredTimescale: 600), actualTime: nil)
    let bitmap = NSBitmapImageRep(cgImage: cg)
    try bitmap.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent("frame-\(index).png"))
    print("\(index): \(second)s")
}
let cell = NSSize(width: 260, height: 585)
let sheet = NSImage(size: NSSize(width: cell.width * 4, height: cell.height * ceil(Double(seconds.count) / 4)))
sheet.lockFocus()
NSColor.white.setFill(); NSRect(origin: .zero, size: sheet.size).fill()
for (index, second) in seconds.enumerated() {
    let image = NSImage(contentsOf: output.appendingPathComponent("frame-\(index).png"))!
    let x = CGFloat(index % 4) * cell.width
    let y = sheet.size.height - CGFloat(index / 4 + 1) * cell.height
    image.draw(in: NSRect(x: x, y: y+25, width: cell.width, height: cell.height-25))
    NSString(string: String(format: "Frame %d · %.1fs", index, second)).draw(at: NSPoint(x:x+8,y:y+5), withAttributes: [.font:NSFont.systemFont(ofSize:14),.foregroundColor:NSColor.black])
}
sheet.unlockFocus()
try NSBitmapImageRep(data:sheet.tiffRepresentation!)!.representation(using:.png,properties:[:])!.write(to:output.appendingPathComponent("contact.png"))
