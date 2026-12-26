import Capacitor
import Foundation
import UserNotifications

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

/// The "Set Done" button on the "Rest Is Over" alert. Handled here because the page is asleep while
/// the phone is locked. Everything else goes on to Capacitor.
final class RestAlert: NSObject, UNUserNotificationCenterDelegate {
    static let category = "rest", done = "set-done"
    static let shared = RestAlert()
    private weak var next: UNUserNotificationCenterDelegate?

    /// Called at launch, and again once Capacitor has put its own delegate in.
    func install() {
        let center = UNUserNotificationCenter.current()
        if center.delegate !== self { next = center.delegate }
        center.delegate = self
        center.setNotificationCategories([UNNotificationCategory(identifier: RestAlert.category, actions: [UNNotificationAction(identifier: RestAlert.done, title: "Set Done", options: [])], intentIdentifiers: [])])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.actionIdentifier == RestAlert.done, #available(iOS 17.0, *) {
            Task { @MainActor in
                await LiveCards.nextSetDone()
                completionHandler()
            }
            return
        }
        if next?.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler) == nil { completionHandler() }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if next?.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: completionHandler) == nil { completionHandler([]) }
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
        RestAlert.shared.install()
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
                card.carry(from: old)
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

    private func js(_ t: WorkoutCard.Tap) -> [String: Any] {
        var o: [String: Any] = ["key": t.key, "weight": t.weight]
        if let r = t.reps { o["reps"] = r }
        return o
    }

    /// Hands over what was tapped on the lock screen, once.
    @objc func take(_ call: CAPPluginCall) {
        let owner = call.getString("owner") ?? ""
        run {
            guard var card = WorkoutCard.load(), card.owner == owner, card.waiting else { call.resolve(["taps": [], "edits": [], "restTouched": false]); return }
            var out: [String: Any] = ["taps": card.taps.map(self.js), "edits": card.edits.map(self.js), "restTouched": card.restTouched]
            if let at = card.finishedAt { out["finishedAt"] = at }
            if let r = card.rest { out["rest"] = ["endsAt": r.endsAt, "total": r.total] }
            card.taken()
            UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["2"]) // LiveCards.doneAlert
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
