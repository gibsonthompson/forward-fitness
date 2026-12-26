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
    let state: WorkoutAttributes.ContentState
    let resting: Bool
    let shades: Shades
    var body: some View {
        if let key = state.key {
            HStack(spacing: 0) {
                if state.ending {
                    Button(intent: AskToEndIntent(ask: false)) { CardButtonLabel(text: "Keep Going", color: shades.soft, ink: shades.ink) }
                    Button(intent: FinishIntent()) { CardButtonLabel(text: "End Workout", color: CardStyle.red) }
                } else {
                Button(intent: AskToEndIntent(ask: true)) { CardButtonLabel(text: "End", color: shades.soft, ink: shades.red) }.frame(width: 66)
                if resting { Button(intent: SkipRestIntent()) { CardButtonLabel(text: "Skip Rest", color: shades.soft, ink: shades.ink) } }
                else if state.canPutOff { Button(intent: PutOffIntent(key: key)) { CardButtonLabel(text: "Do Later", color: shades.soft, ink: shades.ink) } }
                Button(intent: SetDoneIntent(key: key)) { CardButtonLabel(text: "Set Done", color: CardStyle.blue) }
                }
            }
            .buttonStyle(.plain)
        } else if !state.finished {
            Button(intent: FinishIntent()) { CardButtonLabel(text: "Finish Workout", color: CardStyle.blue) }.buttonStyle(.plain)
        }
    }
}

struct WeightButton: View {
    let key: String, by: Double, shades: Shades
    var body: some View {
        if #available(iOS 26.0, *) { Button(intent: QuickWeightIntent(key: key, by: by)) { StepLabel(plus: by > 0, shades: shades) } } else { Button(intent: WeightIntent(key: key, by: by)) { StepLabel(plus: by > 0, shades: shades) } }
    }
}

struct RepsButton: View {
    let key: String, by: Double, shades: Shades
    var body: some View {
        if #available(iOS 26.0, *) { Button(intent: QuickRepsIntent(key: key, by: by)) { StepLabel(plus: by > 0, shades: shades) } } else { Button(intent: RepsIntent(key: key, by: by)) { StepLabel(plus: by > 0, shades: shades) } }
    }
}

struct WorkoutSteppers: View {
    let state: WorkoutAttributes.ContentState
    let shades: Shades
    var body: some View {
        if let key = state.key {
            HStack(spacing: 0) {
                StepperRow(value: StepperRow<EmptyView, EmptyView>.number(state.weight), unit: "lb") { WeightButton(key: key, by: -5, shades: shades) } plus: { WeightButton(key: key, by: 5, shades: shades) }
                StepperRow(value: state.reps.map { String(Int($0)) } ?? "–", unit: state.reps == 1 ? "rep" : "reps") { RepsButton(key: key, by: -1, shades: shades) } plus: { RepsButton(key: key, by: 1, shades: shades) }
            }
            .buttonStyle(.plain)
        }
    }
}

struct WorkoutLive: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutAttributes.self) { c in
            let rest = resting(c)
            Group {
                if c.state.key == nil {
                    AllDoneView(done: c.state.done, total: c.state.total, finished: c.state.finished) { WorkoutButtons(state: c.state, resting: false, shades: .light) }
                } else {
                    WorkoutCardView(exercise: c.state.exercise, set: c.state.set, note: c.state.note, noteNow: c.state.noteNow) {
                        ClockLabel(startedAt: c.attributes.startedAt, restEndsAt: rest)
                    } steppers: {
                        WorkoutSteppers(state: c.state, shades: .light)
                    } buttons: {
                        WorkoutButtons(state: c.state, resting: rest != nil, shades: .light)
                    }
                }
            }
            .environment(\.colorScheme, .light)
            .activityBackgroundTint(.white)
            .activitySystemActionForegroundColor(.black)
        } dynamicIsland: { c in
            let rest = resting(c)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(c.state.key == nil ? "All Sets Done" : c.state.exercise).font(.system(size: 17, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        Text(c.state.set).font(.system(size: 14, weight: .medium)).foregroundStyle(Shades.dark.dim)
                    }
                    .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 1) {
                        if let end = rest { Countdown(to: end).font(.system(size: 22, weight: .bold)).foregroundStyle(Shades.dark.blue).frame(width: 74, alignment: .trailing) } else { Text("\(c.state.done) of \(c.state.total)").font(.system(size: 17, weight: .bold)) }
                        Text(c.state.key == nil ? "" : c.state.weight > 0 ? WorkoutCard.lbs(c.state.weight) : "").font(.system(size: 14, weight: .medium)).foregroundStyle(Shades.dark.dim).lineLimit(1)
                    }
                    .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) { WorkoutButtons(state: c.state, resting: rest != nil, shades: .dark) }
            } compactLeading: {
                Image(systemName: "dumbbell.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(Shades.dark.blue)
            } compactTrailing: {
                if let end = rest { Countdown(to: end).font(.system(size: 14, weight: .bold)).foregroundStyle(Shades.dark.blue).frame(width: 40) } else { Text("\(c.state.done)/\(c.state.total)").font(.system(size: 14, weight: .bold)).monospacedDigit() }
            } minimal: {
                Image(systemName: "dumbbell.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(Shades.dark.blue)
            }
        }
    }
}

struct RunLive: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RunAttributes.self) { c in
            RunCardView(distance: c.state.distance, unit: c.attributes.unit, pace: c.state.pace, clockStart: c.state.clockStart, pausedAt: c.state.pausedAt, lost: c.isStale)
                .environment(\.colorScheme, .light)
                .activityBackgroundTint(Color.white)
                .activitySystemActionForegroundColor(.black)
        } dynamicIsland: { c in
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) { RunCardView(distance: c.state.distance, unit: c.attributes.unit, pace: c.state.pace, clockStart: c.state.clockStart, pausedAt: c.state.pausedAt, lost: c.isStale, shades: .dark) }
            } compactLeading: {
                Image(systemName: "figure.run").font(.system(size: 13, weight: .bold)).foregroundStyle(Shades.dark.orange)
            } compactTrailing: {
                Text(String(format: "%.2f", c.state.distance)).font(.system(size: 14, weight: .bold)).monospacedDigit()
            } minimal: {
                Image(systemName: "figure.run").font(.system(size: 13, weight: .bold)).foregroundStyle(Shades.dark.orange)
            }
        }
    }
}
