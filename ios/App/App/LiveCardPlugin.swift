import Capacitor
import Foundation

/// Runs work in order. Two card updates at once could start two cards.
final class OneAtATime {
    private var last: Task<Void, Never>?
    private let lock = NSLock()
    func run(_ work: @escaping @MainActor () async -> Void) {
        lock.lock()
        defer { lock.unlock() }
        let before = last
        last = Task { @MainActor in
            await before?.value
            await work()
        }
    }
}

/// The workout card on the lock screen. The web side is src/services/liveCard.js.
/// Runs have their own card, updated from RunLocationPlugin because the page is asleep then.
@objc(LiveCardPlugin)
class LiveCardPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LiveCardPlugin"
    let jsName = "LiveCard"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "workout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise)
    ]

    override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(tapped), name: .liveCardTapped, object: nil)
    }

    @objc private func tapped() {
        notifyListeners("tapped", data: [:])
    }

    private let tasks = OneAtATime()
    private func run(_ work: @escaping @MainActor () async -> Void) { tasks.run(work) }

    @objc func workout(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *), var card = WorkoutCard(call.options as? [String: Any] ?? [:]) else { call.resolve(); return }
        run {
            if let old = WorkoutCard.load(), old.owner == card.owner {
                // The page doesn't know about these taps yet, so its list is out of date. It sends a new one after taking them.
                if old.waiting { self.tapped(); call.resolve(); return }
                card.rest = old.rest
                card.lastTap = old.lastTap
            }
            WorkoutCard.save(card)
            await LiveCards.show(card)
            call.resolve()
        }
    }

    /// endsAt and total, or nothing when there's no rest.
    @objc func rest(_ call: CAPPluginCall) {
        let endsAt = call.getDouble("endsAt"), total = call.getDouble("total") ?? 0
        guard #available(iOS 17.0, *) else { call.resolve(); return }
        run {
            if var card = WorkoutCard.load() {
                if card.waiting { self.tapped(); call.resolve(); return }
                let rest = endsAt.map { WorkoutCard.Rest(endsAt: $0, total: total) }
                if card.rest != rest {
                    card.rest = rest
                    WorkoutCard.save(card)
                    await LiveCards.show(card)
                }
            }
            call.resolve()
        }
    }

    /// Hands over what was tapped on the lock screen, once.
    @objc func take(_ call: CAPPluginCall) {
        let owner = call.getString("owner") ?? ""
        run {
            guard var card = WorkoutCard.load(), card.owner == owner, card.waiting else { call.resolve(["taps": [], "restTouched": false]); return }
            var out: [String: Any] = ["taps": card.taps.map { t -> [String: Any] in t.reps.map { ["key": t.key, "reps": $0] } ?? ["key": t.key] }, "restTouched": card.restTouched]
            if let r = card.rest { out["rest"] = ["endsAt": r.endsAt, "total": r.total] }
            card.taken()
            WorkoutCard.save(card)
            call.resolve(out)
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        run {
            WorkoutCard.save(nil)
            if #available(iOS 17.0, *) { await LiveCards.endWorkout() }
            call.resolve()
        }
    }
}
