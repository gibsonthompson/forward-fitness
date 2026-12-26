import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@main
struct LiveBundle: WidgetBundle {
    var body: some Widget {
        WorkoutLive()
        RunLive()
    }
}

private func resting(_ c: ActivityViewContext<WorkoutAttributes>) -> Date? {
    guard !c.isStale, let end = c.state.restEndsAt, end > Date() else { return nil }
    return end
}

struct WorkoutButtons: View {
    let key: String?
    let resting: Bool
    var body: some View {
        if let key {
            HStack(spacing: 10) {
                if resting { Button(intent: SkipRestIntent()) { CardButtonLabel(text: "Skip Rest", color: .white.opacity(0.16)) } }
                Button(intent: SetDoneIntent(key: key)) { CardButtonLabel(text: "Set Done", color: CardStyle.blue) }
            }
            .buttonStyle(.plain)
        }
    }
}

struct WorkoutLive: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutAttributes.self) { c in
            let rest = resting(c)
            WorkoutCardView(name: c.attributes.name, startedAt: c.attributes.startedAt, exercise: c.state.exercise, set: c.state.set, detail: c.state.detail, done: c.state.done, total: c.state.total, restEndsAt: rest) {
                WorkoutButtons(key: c.state.key, resting: rest != nil)
            }
            .activityBackgroundTint(CardStyle.background)
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { c in
            let rest = resting(c)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(c.state.exercise).font(.system(size: 17, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        Text(c.state.set).font(.system(size: 14, weight: .medium)).foregroundStyle(CardStyle.dim)
                    }
                    .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 1) {
                        if let end = rest { Countdown(to: end).font(.system(size: 22, weight: .bold)).foregroundStyle(CardStyle.blue).frame(width: 74, alignment: .trailing) } else { Text("\(c.state.done) of \(c.state.total)").font(.system(size: 17, weight: .bold)) }
                        Text(c.state.key == nil ? "" : c.state.detail).font(.system(size: 14, weight: .medium)).foregroundStyle(CardStyle.dim).lineLimit(1)
                    }
                    .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) { WorkoutButtons(key: c.state.key, resting: rest != nil).padding(.top, 4) }
            } compactLeading: {
                Image(systemName: "dumbbell.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(CardStyle.blue)
            } compactTrailing: {
                if let end = rest { Countdown(to: end).font(.system(size: 14, weight: .bold)).foregroundStyle(CardStyle.blue).frame(width: 40) } else { Text("\(c.state.done)/\(c.state.total)").font(.system(size: 14, weight: .bold)).monospacedDigit() }
            } minimal: {
                Image(systemName: "dumbbell.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(CardStyle.blue)
            }
        }
    }
}

struct RunLive: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RunAttributes.self) { c in
            RunCardView(distance: c.state.distance, unit: c.attributes.unit, pace: c.state.pace, clockStart: c.state.clockStart, pausedAt: c.state.pausedAt, lost: c.isStale)
                .activityBackgroundTint(CardStyle.background)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { c in
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { RunCardView(distance: c.state.distance, unit: c.attributes.unit, pace: c.state.pace, clockStart: c.state.clockStart, pausedAt: c.state.pausedAt, lost: c.isStale) }
            } compactLeading: {
                Image(systemName: "figure.run").font(.system(size: 13, weight: .bold)).foregroundStyle(CardStyle.orange)
            } compactTrailing: {
                Text(String(format: "%.2f", c.state.distance)).font(.system(size: 14, weight: .bold)).monospacedDigit()
            } minimal: {
                Image(systemName: "figure.run").font(.system(size: 13, weight: .bold)).foregroundStyle(CardStyle.orange)
            }
        }
    }
}
