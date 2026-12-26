import Foundation

/// Counts distance and splits natively, so the voice can speak while iOS has the web page frozen.
/// The rules are the ones in addPoint() in src/lib/runTracker.js. Change both together. The page
/// stays the one true record of the run. This only decides when to talk, and what to say.
struct RunTally {
    var unitM: Double
    var from: Double // ms. Fixes from before this don't count
    var distanceM = 0.0
    var movingS = 0.0
    var splits: [Double] = []
    var splitStartS = 0.0
    var breakNext = false
    var last: RunPoint?
    private var bad = 0

    init(unitM: Double, from: Double) {
        self.unitM = unitM
        self.from = from
    }

    /// What the page sends when recording starts or resumes.
    init?(_ o: [String: Any]) {
        func num(_ k: String) -> Double? { return (o[k] as? NSNumber)?.doubleValue }
        guard let unit = num("unitM"), unit > 0, let from = num("from") else { return nil }
        self.init(unitM: unit, from: from)
        distanceM = num("distanceM") ?? 0
        movingS = num("movingS") ?? 0
        splitStartS = num("splitStartS") ?? 0
        splits = (o["splits"] as? [NSNumber])?.map { $0.doubleValue } ?? []
        breakNext = (o["breakNext"] as? NSNumber)?.boolValue ?? false
        if let p = (o["last"] as? [NSNumber])?.map({ $0.doubleValue }), p.count == 3 {
            last = RunPoint(t: p[0], lat: p[1], lon: p[2], acc: 0)
        }
    }

    /// Returns true when this fix finished a mile or km.
    mutating func add(_ raw: RunPoint) -> Bool {
        guard raw.t >= from, raw.acc <= 30 else { return false }
        // Rounded like the page does, or the two slowly drift apart.
        let p = RunPoint(t: raw.t.rounded(), lat: (raw.lat * 1e6).rounded() / 1e6, lon: (raw.lon * 1e6).rounded() / 1e6, acc: raw.acc)
        guard let l = last, !breakNext else { last = p; breakNext = false; return false }
        let dt = (p.t - l.t) / 1000
        if dt <= 0 { return false }
        let d = RunTally.metres(l, p)
        if d < 4 { return false }
        let speed = d / dt
        if speed > 9 {
            bad += 1
            if bad >= 5 { bad = 0; last = p }
            return false
        }
        bad = 0
        last = p
        let before = (d: distanceM, s: movingS)
        distanceM += d
        movingS += speed < 0.6 ? min(dt, d / 1.4) : dt
        var crossed = false
        while distanceM >= Double(splits.count + 1) * unitM {
            let edge = Double(splits.count + 1) * unitM
            let at = before.s + (movingS - before.s) * ((edge - before.d) / d)
            splits.append((at - splitStartS).rounded())
            splitStartS = at
            crossed = true
        }
        return crossed
    }

    /// The same words as splitSpeech() in runTracker.js.
    var speech: String {
        let n = splits.count, unit = unitM > 1200 ? "mile" : "kilometer"
        let total = splits.reduce(0, +)
        var text = "\(n) \(unit)\(n == 1 ? "" : "s"). Time, \(RunTally.spoken(total))."
        if n > 1 { text += " Last \(unit), \(RunTally.spoken(splits[n - 1])). Average, \(RunTally.spoken(total / Double(n)))." }
        return text
    }

    static func spoken(_ seconds: Double) -> String {
        let s = max(0, Int(seconds.rounded()))
        let parts = [(s / 3600, "hour"), (s % 3600 / 60, "minute"), (s % 60, "second")]
            .filter { $0.0 > 0 }.map { "\($0.0) \($0.1)\($0.0 == 1 ? "" : "s")" }
        return parts.isEmpty ? "0 seconds" : parts.joined(separator: " ")
    }

    static func metres(_ a: RunPoint, _ b: RunPoint) -> Double {
        let rad = Double.pi / 180
        let dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad
        let h = pow(sin(dLat / 2), 2) + cos(a.lat * rad) * cos(b.lat * rad) * pow(sin(dLon / 2), 2)
        return 2 * 6371008.8 * asin(min(1, h.squareRoot()))
    }
}
