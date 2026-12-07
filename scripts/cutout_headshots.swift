// Cuts the background out of head-coach photos (macOS Vision foreground mask) and writes transparent PNGs.
// Usage: cutout_headshots <input dir of .jpg> <output dir>
// Prints one line per file: name, size, share of the picture kept (a person fills roughly a third to two thirds).
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 3 else { print("usage: cutout_headshots <in dir> <out dir>"); exit(2) }
let inDir = URL(fileURLWithPath: args[1]), outDir = URL(fileURLWithPath: args[2])
try? FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)
let context = CIContext()
let useAvif = (CGImageDestinationCopyTypeIdentifiers() as? [String] ?? []).contains("public.avif")
let outType = (useAvif ? "public.avif" : "public.png") as CFString
let ext = useAvif ? "avif" : "png"
let files = (try? FileManager.default.contentsOfDirectory(at: inDir, includingPropertiesForKeys: nil))?.filter { $0.pathExtension.lowercased() == "jpg" }.sorted { $0.path < $1.path } ?? []
for file in files {
    let name = file.deletingPathExtension().lastPathComponent
    let handler = VNImageRequestHandler(url: file, options: [:])
    let request = VNGenerateForegroundInstanceMaskRequest()
    do {
        try handler.perform([request])
        guard let result = request.results?.first else { print("\(name) NO-MASK"); continue }
        let buffer = try result.generateMaskedImage(ofInstances: result.allInstances, from: handler, croppedToInstancesExtent: false)
        let image = CIImage(cvPixelBuffer: buffer)
        guard let cg = context.createCGImage(image, from: image.extent, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!) else { print("\(name) NO-IMAGE"); continue }
        let target = outDir.appendingPathComponent("\(name).\(ext)")
        guard let dest = CGImageDestinationCreateWithURL(target as CFURL, outType, 1, nil) else { continue }
        CGImageDestinationAddImage(dest, cg, nil)
        CGImageDestinationFinalize(dest)
        var kept = 0
        var total = 0
        if let data = cg.dataProvider?.data, let ptr = CFDataGetBytePtr(data) {
            let bpp = cg.bitsPerPixel / 8
            let pixels = cg.width * cg.height
            for i in stride(from: 0, to: pixels, by: 4) {
                total += 1
                if ptr[i * bpp + 3] > 128 { kept += 1 }
            }
        }
        print("\(name) \(cg.width)x\(cg.height) kept \(Int(100.0 * Double(kept) / Double(max(total, 1))))%")
    } catch { print("\(name) ERROR \(error)") }
}
