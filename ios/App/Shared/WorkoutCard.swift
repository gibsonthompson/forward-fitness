import Foundation

/// The workout on the lock screen. The page sends the sets still to do, in order, so "Set Done" can
/// move on by itself while iOS has the page frozen. The page stays the one true record: what was
/// tapped waits in `taps` until the page takes it (src/services/liveCard.js).
struct WorkoutCard: Codable, Equatable {
    struct Row: Codable, Equatable {
        var key: String
        var exercise: String
        var set: String // "Set 2 of 4"
        var detail: String // "135 lbs × 8", or empty
        var reps: Double? // what gets logged if they typed nothing
    }
    struct Tap: Codable, Equatable {
        var key: String
        var reps: Double?
    }
    struct Rest: Codable, Equatable {
        var endsAt: Double // ms since 1970
        var total: Double // seconds
    }

    var owner: String
    var name: String
    var startedAt: Double
    var sets: [Row]
    var done: Int
    var total: Int
    var restSeconds: Double
    var rest: Rest?
    var taps: [Tap] = []
    var restTouched = false
    var lastTap = 0.0

    init?(_ o: [String: Any]) {
        guard let owner = o["owner"] as? String, let name = o["name"] as? String, let rows = o["sets"] as? [[String: Any]] else { return nil }
        func num(_ k: String) -> Double { return (o[k] as? NSNumber)?.doubleValue ?? 0 }
        self.owner = owner
        self.name = name
        startedAt = num("startedAt")
        done = Int(num("done"))
        total = Int(num("total"))
        restSeconds = num("restSeconds")
        sets = rows.compactMap { r in
            guard let key = r["key"] as? String, let exercise = r["exercise"] as? String else { return nil }
            return Row(key: key, exercise: exercise, set: r["set"] as? String ?? "", detail: r["detail"] as? String ?? "", reps: (r["reps"] as? NSNumber)?.doubleValue)
        }
    }

    /// Something was tapped here that the page hasn't heard about yet.
    var waiting: Bool { return !taps.isEmpty || restTouched }

    /// False when it isn't the set on show, or it's a second tap by accident.
    mutating func finish(_ key: String, now: Double) -> Bool {
        guard let first = sets.first, first.key == key, now - lastTap > 1500 else { return false }
        lastTap = now
        sets.removeFirst()
        taps.append(Tap(key: key, reps: first.reps))
        done += 1
        rest = restSeconds > 0 && !sets.isEmpty ? Rest(endsAt: now + restSeconds * 1000, total: restSeconds) : nil
        restTouched = true
        return true
    }

    mutating func skipRest() {
        rest = nil
        restTouched = true
    }

    mutating func taken() {
        taps = []
        restTouched = false
    }

    private static let store = "live-workout"
    static func load() -> WorkoutCard? {
        return UserDefaults.standard.data(forKey: store).flatMap { try? JSONDecoder().decode(WorkoutCard.self, from: $0) }
    }
    static func save(_ card: WorkoutCard?) {
        if let c = card, let data = try? JSONEncoder().encode(c) { UserDefaults.standard.set(data, forKey: store) } else { UserDefaults.standard.removeObject(forKey: store) }
    }
}
