import ActivityKit
import AppIntents
import Foundation
import UserNotifications

// Lock screen cards. Shared by the app, which starts and updates them, and the Live extension,
// which draws them. iOS 17 and newer, because that's where buttons on a card start.

@available(iOS 17.0, *)
struct WorkoutAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var key: String? // nil when every set is done
        var exercise: String
        var set: String
        var detail: String
        var done: Int
        var total: Int
        var restEndsAt: Date?
    }
    var name: String
    var startedAt: Date
}

@available(iOS 17.0, *)
struct RunAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var distance: Double // in miles or km
        var pace: Int? // seconds per mile or km
        var clockStart: Date // the run clock counts from here
        var pausedAt: Double? // seconds on the clock while paused
    }
    var unit: String // "mi" or "km"
}

@available(iOS 17.0, *)
struct SetDoneIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Set Done"
    static var isDiscoverable = false
    @Parameter(title: "Set") var key: String
    init() {}
    init(key: String) { self.key = key }
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.setDone(key)
        #endif
        return .result()
    }
}

@available(iOS 17.0, *)
struct SkipRestIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Skip Rest"
    static var isDiscoverable = false
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.skipRest()
        #endif
        return .result()
    }
}

#if !LIVE_EXTENSION
extension Notification.Name {
    static let liveCardTapped = Notification.Name("liveCardTapped")
}

@available(iOS 17.0, *)
@MainActor
enum LiveCards {
    static func setDone(_ key: String) async {
        guard var card = WorkoutCard.load(), card.finish(key, now: Date().timeIntervalSince1970 * 1000) else { return }
        await tapped(card)
    }

    static func skipRest() async {
        guard var card = WorkoutCard.load() else { return }
        card.skipRest()
        await tapped(card)
    }

    private static func tapped(_ card: WorkoutCard) async {
        WorkoutCard.save(card)
        setRestAlert(card.rest)
        await show(card)
        NotificationCenter.default.post(name: .liveCardTapped, object: nil) // in case the page is awake
    }

    /// Starts the card, or updates the one that's up. Starting only works with the app open.
    static func show(_ card: WorkoutCard) async {
        let first = card.sets.first
        let rest = card.rest.map { Date(timeIntervalSince1970: $0.endsAt / 1000) }.flatMap { $0 > Date() ? $0 : nil }
        let state = WorkoutAttributes.ContentState(key: first?.key, exercise: first?.exercise ?? "All Sets Done", set: first?.set ?? "", detail: first?.detail ?? "Open the app to save it.", done: card.done, total: card.total, restEndsAt: rest)
        // iOS redraws the card when it goes stale, which is how it notices that the rest is over.
        let content = ActivityContent(state: state, staleDate: rest)
        let start = Date(timeIntervalSince1970: card.startedAt / 1000)
        var current: Activity<WorkoutAttributes>?
        for a in Activity<WorkoutAttributes>.activities {
            if current == nil, a.activityState == .active || a.activityState == .stale, a.attributes.name == card.name, abs(a.attributes.startedAt.timeIntervalSince(start)) < 1 { current = a } else { await a.end(nil, dismissalPolicy: .immediate) }
        }
        if let a = current { await a.update(content); return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        _ = try? Activity.request(attributes: WorkoutAttributes(name: card.name, startedAt: start), content: content)
    }

    static func endWorkout() async {
        for a in Activity<WorkoutAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
    }

    /// The same alert as setRestAlert() in src/services/alerts.js, under the same id, so the page can cancel it.
    private static func setRestAlert(_ rest: WorkoutCard.Rest?) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["1"])
        guard let r = rest else { return }
        let left = r.endsAt / 1000 - Date().timeIntervalSince1970
        guard left > 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = "Rest Is Over"
        content.body = "Time for your next set."
        content.sound = .default
        center.add(UNNotificationRequest(identifier: "1", content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: left, repeats: false)))
    }

    static func showRun(_ state: RunAttributes.ContentState, unit: String) async {
        // Fixes arrive every second during a run. If they stop, the app was closed and the card says so.
        let content = ActivityContent(state: state, staleDate: state.pausedAt == nil ? Date().addingTimeInterval(180) : nil)
        if let a = Activity<RunAttributes>.activities.first(where: { $0.activityState == .active || $0.activityState == .stale }) { await a.update(content); return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        _ = try? Activity.request(attributes: RunAttributes(unit: unit), content: content)
    }

    static func endRun() async {
        for a in Activity<RunAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
    }
}
#endif
