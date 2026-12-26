import Foundation

/// One GPS fix. `t` is milliseconds since 1970, the same clock JavaScript uses.
struct RunPoint: Equatable {
    let t: Double
    let lat: Double
    let lon: Double
    let acc: Double
    var alt: Double? = nil // metres above sea level, only when iOS trusts it
}

/// Every fix of the run being recorded, in memory and in a file, so a locked phone, a frozen web
/// page or a crash can't lose it. Use from one thread only.
final class PointLog {
    private(set) var points: [RunPoint] = []
    private let url: URL
    private var handle: FileHandle?

    init(url: URL) {
        self.url = url
        guard let data = try? Data(contentsOf: url) else { return }
        for line in String(decoding: data, as: UTF8.self).split(separator: "\n") {
            let v = line.split(separator: ",").compactMap { Double($0) }
            // Five numbers, or six with altitude. A line cut off by a crash has no final 1.
            guard v.count == 5 || v.count == 6, v[v.count - 1] == 1 else { continue }
            points.append(RunPoint(t: v[0], lat: v[1], lon: v[2], acc: v[3], alt: v.count == 6 ? v[4] : nil))
        }
    }

    func append(_ p: RunPoint) {
        points.append(p)
        if handle == nil { openFile() }
        // The leading line break keeps a half-written line from spoiling this one. The final 1 marks a whole line.
        let line = "\n\(p.t),\(p.lat),\(p.lon),\(p.acc),\(p.alt.map { "\($0)," } ?? "")1"
        do { try handle?.write(contentsOf: Data(line.utf8)) } catch { handle = nil }
    }

    func points(after t: Double) -> [RunPoint] {
        return points.filter { $0.t > t }
    }

    func clear() {
        points = []
        try? handle?.close()
        handle = nil
        try? FileManager.default.removeItem(at: url)
    }

    private func openFile() {
        let files = FileManager.default
        try? files.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        if !files.fileExists(atPath: url.path) {
            var attributes: [FileAttributeKey: Any] = [:]
            #if os(iOS)
            attributes[.protectionKey] = FileProtectionType.completeUntilFirstUserAuthentication // writable while locked
            #endif
            files.createFile(atPath: url.path, contents: nil, attributes: attributes)
            var file = url
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? file.setResourceValues(values)
        }
        handle = try? FileHandle(forWritingTo: url)
        _ = try? handle?.seekToEnd()
    }
}
