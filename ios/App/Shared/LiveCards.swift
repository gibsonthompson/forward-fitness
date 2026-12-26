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
        var note: String
        var noteNow: Bool // before this set, not a heads-up
        var weight: Double
        var reps: Double?
        var done: Int
        var total: Int
        var restEndsAt: Date?
        var canPutOff: Bool
        var finished: Bool
        var ending: Bool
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

// Each says it may run without unlocking. iOS has the last word on that.
@available(iOS 17.0, *)
struct SetDoneIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Set Done"
    static var isDiscoverable = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Key") var key: String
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
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    init() {}
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.change { $0.skipRest() }
        #endif
        return .result()
    }
}

@available(iOS 17.0, *)
struct WeightIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Change Weight"
    static var isDiscoverable = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Key") var key: String
    @Parameter(title: "By") var by: Double
    init() {}
    init(key: String, by: Double) { self.key = key; self.by = by }
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.change { $0.addWeight(key, by) }
        #endif
        return .result()
    }
}

@available(iOS 17.0, *)
struct RepsIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Change Reps"
    static var isDiscoverable = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Key") var key: String
    @Parameter(title: "By") var by: Double
    init() {}
    init(key: String, by: Double) { self.key = key; self.by = by }
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.change { $0.addReps(key, by) }
        #endif
        return .result()
    }
}

// iOS keeps a LiveActivityIntent busy for up to 3 seconds after it runs, which made quick taps on
// minus and plus crawl. From iOS 26 a plain intent can do the job without that. `.foreground(.dynamic)`
// is what makes it run in the app instead of the extension. It never opens the app.
@available(iOS 26.0, *)
struct QuickWeightIntent: AppIntent {
    static var title: LocalizedStringResource { "Change Weight" }
    static var isDiscoverable: Bool { false }
    static var authenticationPolicy: IntentAuthenticationPolicy { .alwaysAllowed }
    static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }
    @Parameter(title: "Set") var key: String
    @Parameter(title: "By") var by: Double
    init() {}
    init(key: String, by: Double) { self.key = key; self.by = by }
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.change { $0.addWeight(key, by) }
        #endif
        return .result()
    }
}

@available(iOS 26.0, *)
struct QuickRepsIntent: AppIntent {
    static var title: LocalizedStringResource { "Change Reps" }
    static var isDiscoverable: Bool { false }
    static var authenticationPolicy: IntentAuthenticationPolicy { .alwaysAllowed }
    static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }
    @Parameter(title: "Set") var key: String
    @Parameter(title: "By") var by: Double
    init() {}
    init(key: String, by: Double) { self.key = key; self.by = by }
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.change { $0.addReps(key, by) }
        #endif
        return .result()
    }
}

@available(iOS 17.0, *)
struct PutOffIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Do Later"
    static var isDiscoverable = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Key") var key: String
    init() {}
    init(key: String) { self.key = key }
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.change { $0.putOff(key) }
        #endif
        return .result()
    }
}

@available(iOS 17.0, *)
struct FinishIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Finish Workout"
    static var isDiscoverable = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    init() {}
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.change { $0.end(now: Date().timeIntervalSince1970 * 1000) }
        #endif
        return .result()
    }
}

/// The first tap asks, so a stray one can't end the workout.
@available(iOS 17.0, *)
struct AskToEndIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "End Workout"
    static var isDiscoverable = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Ask") var ask: Bool
    init() {}
    init(ask: Bool) { self.ask = ask }
    func perform() async throws -> some IntentResult {
        #if !LIVE_EXTENSION
        await LiveCards.change { $0.ending = ask ? true : nil }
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

    /// From the button on the "Rest Is Over" alert, which doesn't know which set is up.
    static func nextSetDone() async {
        if let key = WorkoutCard.load()?.sets.first?.key { await setDone(key) }
    }

    static func change(_ how: (inout WorkoutCard) -> Void) async {
        guard var card = WorkoutCard.load() else { return }
        let old = card
        how(&card)
        if card != old { await tapped(card) }
    }

    private static var telling: Task<Void, Never>?

    /// The card first, because that's what they're looking at.
    private static func tapped(_ card: WorkoutCard) async {
        WorkoutCard.save(card)
        await show(card)
        setRestAlert(card)
        if card.finishedAt != nil, card.done > 0 { sayDone(card) }
        // The page may be awake. Wait for a pause in the tapping, or it redraws the whole workout each time.
        telling?.cancel()
        telling = Task {
            try? await Task.sleep(nanoseconds: 700_000_000)
            if !Task.isCancelled { NotificationCenter.default.post(name: .liveCardTapped, object: nil) }
        }
    }

    /// Starts the card, or updates the one that's up. Starting only works with the app open.
    static func show(_ card: WorkoutCard) async {
        let first = card.finishedAt == nil ? card.sets.first : nil, note = card.note
        let rest = card.rest.map { Date(timeIntervalSince1970: $0.endsAt / 1000) }.flatMap { $0 > Date() ? $0 : nil }
        let state = WorkoutAttributes.ContentState(key: first?.key, exercise: first?.exercise ?? "", set: first?.set ?? "", note: note?.text ?? "", noteNow: note?.now ?? false, weight: first?.weight ?? 0, reps: first?.reps, done: card.done, total: card.total, restEndsAt: rest, canPutOff: first != nil && card.canPutOff, finished: card.finishedAt != nil, ending: card.ending == true)
        // iOS redraws the card when it goes stale, which is how it notices that the rest is over.
        let content = ActivityContent(state: state, staleDate: rest)
        let start = Date(timeIntervalSince1970: card.startedAt / 1000)
        var current: Activity<WorkoutAttributes>?
        for a in Activity<WorkoutAttributes>.activities {
            if current == nil, a.activityState == .active || a.activityState == .stale, a.attributes.name == card.name, abs(a.attributes.startedAt.timeIntervalSince(start)) < 1 { current = a } else { await a.end(nil, dismissalPolicy: .immediate) }
        }
        if let a = current {
            if state.finished { await a.end(content, dismissalPolicy: .after(Date().addingTimeInterval(600))) } else { await a.update(content) }
            return
        }
        guard !state.finished, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        _ = try? Activity.request(attributes: WorkoutAttributes(name: card.name, startedAt: start), content: content)
    }

    static func endWorkout() async {
        for a in Activity<WorkoutAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
    }

    /// The same alert as setRestAlert() in src/services/alerts.js, under the same id, so the page can cancel it.
    private static func setRestAlert(_ card: WorkoutCard) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["1"])
        guard let r = card.rest else { return }
        let left = r.endsAt / 1000 - Date().timeIntervalSince1970
        guard left > 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = "Rest Is Over"
        content.body = card.restText
        content.categoryIdentifier = RestAlert.category
        content.sound = .default
        center.add(UNNotificationRequest(identifier: "1", content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: left, repeats: false)))
    }

    static let doneAlert = "2"
    private static func sayDone(_ card: WorkoutCard) {
        let content = UNMutableNotificationContent()
        content.title = "Workout Complete"
        content.body = card.doneText
        content.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: doneAlert, content: content, trigger: nil))
    }

    static var anyUp: Bool { return !Activity<WorkoutAttributes>.activities.isEmpty || !Activity<RunAttributes>.activities.isEmpty }

    /// The app was swiped away. Takes the cards and the rest alert down and waits for it, because the app
    /// is gone right after. The sets stay saved on the phone, and the workout can be resumed.
    nonisolated static func appClosed() {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["1"])
        let done = DispatchSemaphore(value: 0)
        Task.detached {
            for a in Activity<WorkoutAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
            for a in Activity<RunAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
            done.signal()
        }
        _ = done.wait(timeout: .now() + 2)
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
