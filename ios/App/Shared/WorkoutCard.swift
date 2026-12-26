import Foundation

/// The workout on the lock screen. The page sends the sets still to do, in order, so the whole
/// workout can be done here while iOS has the page frozen. The page stays the one true record: what
/// was done here waits in `taps` and `edits` until the page takes it (src/services/liveCard.js).
struct WorkoutCard: Codable, Equatable {
    struct Row: Codable, Equatable {
        var key: String
        var group: String // the exercise this set belongs to
        var exercise: String
        var set: String // "Set 2 of 4"
        var warmup: Bool
        var weight: Double // lbs, 0 for none
        var reps: Double? // what gets logged if they typed nothing
    }
    struct Tap: Codable, Equatable {
        var key: String
        var weight: Double
        var reps: Double?
    }
    struct Rest: Codable, Equatable {
        var endsAt: Double // ms since 1970
        var total: Double // seconds
    }
    /// A word about the weight. `now` means before this set, otherwise it's a heads-up.
    struct Note: Equatable {
        var text: String
        var now: Bool
    }

    var owner: String
    var name: String
    var startedAt: Double
    var sets: [Row]
    var done: Int
    var total: Int
    var restSeconds: Double
    var lastGroup: String? // the last set done, to say when the weight changes
    var lastWeight: Double?
    var rest: Rest?
    var taps: [Tap] = []
    var edits: [Tap] = [] // sets not done yet whose weight or reps were changed here
    var later: [String] = [] // exercises put off with "Do Later"
    var finishedAt: Double?
    var ending: Bool? // asked to end, waiting for a yes
    var restOff: Bool? // switched off in the app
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
        restOff = !(o["restOn"] as? Bool ?? true)
        lastGroup = o["lastGroup"] as? String
        lastWeight = (o["lastWeight"] as? NSNumber)?.doubleValue
        sets = rows.compactMap { r in
            guard let key = r["key"] as? String, let exercise = r["exercise"] as? String else { return nil }
            return Row(key: key, group: r["group"] as? String ?? key, exercise: exercise, set: r["set"] as? String ?? "", warmup: r["warmup"] as? Bool ?? false, weight: (r["weight"] as? NSNumber)?.doubleValue ?? 0, reps: (r["reps"] as? NSNumber)?.doubleValue)
        }
    }

    /// Something was done here that the page hasn't heard about yet.
    var waiting: Bool { return !taps.isEmpty || !edits.isEmpty || restTouched || finishedAt != nil }

    /// A newer list from the page. Keeps what only the phone knows.
    mutating func carry(from old: WorkoutCard) {
        rest = old.rest
        lastTap = old.lastTap
        ending = old.ending
        later = old.later.filter { g in sets.contains { $0.group == g } }
        sortLater()
    }

    /// False when it isn't the set on show, or it's a second tap by accident.
    mutating func finish(_ key: String, now: Double) -> Bool {
        guard finishedAt == nil, let first = sets.first, first.key == key, now - lastTap > 1500 else { return false }
        lastTap = now
        ending = nil
        sets.removeFirst()
        edits.removeAll { $0.key == key }
        taps.append(Tap(key: key, weight: first.weight, reps: first.reps))
        later.removeAll { $0 == first.group } // back on it, so its other sets stay next
        lastGroup = first.group
        lastWeight = first.weight
        done += 1
        rest = restOff != true && restSeconds > 0 && !sets.isEmpty ? Rest(endsAt: now + restSeconds * 1000, total: restSeconds) : nil
        restTouched = true
        return true
    }

    /// Ends it with the sets done so far.
    mutating func end(now: Double) {
        guard finishedAt == nil else { return }
        finishedAt = now
        ending = nil
        if rest != nil { skipRest() }
    }

    mutating func skipRest() {
        rest = nil
        restTouched = true
    }

    /// Like the quick buttons in the app: the later sets still at the old weight change too.
    mutating func addWeight(_ key: String, _ by: Double) {
        guard let first = sets.first, first.key == key else { return }
        let old = first.weight
        for i in sets.indices where i == 0 || (sets[i].group == first.group && !sets[i].warmup && sets[i].weight == old) {
            sets[i].weight = max(0, ((sets[i].weight + by) * 10).rounded() / 10)
            edited(sets[i])
        }
    }

    mutating func addReps(_ key: String, _ by: Double) {
        guard let first = sets.first, first.key == key else { return }
        sets[0].reps = max(1, (first.reps ?? 0) + by)
        edited(sets[0])
    }

    private mutating func edited(_ r: Row) {
        edits.removeAll { $0.key == r.key }
        edits.append(Tap(key: r.key, weight: r.weight, reps: r.reps))
    }

    /// Is there another exercise to do first?
    var canPutOff: Bool { return sets.contains { $0.group != sets[0].group } }

    mutating func putOff(_ key: String) {
        guard let first = sets.first, first.key == key, canPutOff else { return }
        later.removeAll { $0 == first.group }
        later.append(first.group)
        sortLater()
    }

    private mutating func sortLater() {
        sets = sets.filter { !later.contains($0.group) } + later.flatMap { g in sets.filter { $0.group == g } }
    }

    /// For the alert after ending it here. Tapping it opens the app, which saves and offers to share.
    var doneText: String { return "\(name), \(done) " + (done == 1 ? "set" : "sets") + ". Tap to save and share it." }

    static func lbs(_ n: Double) -> String { return (n == n.rounded() ? String(Int(n)) : String(n)) + " lb" }

    var note: Note? {
        guard let a = sets.first else { return nil }
        if a.group == lastGroup, let was = lastWeight, a.weight != was, a.weight > 0 {
            return Note(text: (a.weight > was ? "Add " : "Drop ") + WorkoutCard.lbs(abs(a.weight - was)), now: true)
        }
        if a.group != lastGroup, lastGroup != nil { return Note(text: "New Exercise", now: true) }
        guard sets.count > 1 else { return Note(text: "Last Set", now: false) }
        let b = sets[1]
        if b.group != a.group { return Note(text: "Then " + b.exercise, now: false) }
        return b.weight != a.weight && b.weight > 0 ? Note(text: "Next Set " + WorkoutCard.lbs(b.weight), now: false) : nil
    }

    /// For the alert when the rest ends. The same words as restText() in src/lib/liveCard.js.
    var restText: String {
        guard let a = sets.first else { return "Time for your next set." }
        var load: [String] = []
        if a.weight > 0 { load.append(WorkoutCard.lbs(a.weight)) }
        if let r = a.reps { load.append("\(Int(r)) " + (r == 1 ? "rep" : "reps")) }
        let change = note.flatMap { $0.now && a.group == lastGroup ? " " + $0.text + "." : nil } ?? ""
        return a.exercise + (load.isEmpty ? "" : ", " + load.joined(separator: " × ")) + "." + change
    }

    mutating func taken() {
        taps = []
        edits = []
        finishedAt = nil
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
