import SwiftUI

// How the cards look. No ActivityKit in here, so they can be drawn and checked on a Mac.

enum CardStyle {
    static let blue = Color(red: 0.10, green: 0.45, blue: 0.91)
    static let orange = Color(red: 0.92, green: 0.35, blue: 0.05)
}

/// The lock screen card is light. The Dynamic Island is always black.
struct Shades {
    let ink: Color, dim: Color, soft: Color, blue: Color, orange: Color
    static let light = Shades(ink: Color(red: 0.10, green: 0.14, blue: 0.20), dim: Color(red: 0.36, green: 0.40, blue: 0.47), soft: Color(red: 0.93, green: 0.945, blue: 0.965), blue: CardStyle.blue, orange: Color(red: 0.76, green: 0.25, blue: 0.05))
    static let dark = Shades(ink: .white, dim: .white.opacity(0.65), soft: .white.opacity(0.16), blue: Color(red: 0.36, green: 0.64, blue: 1), orange: Color(red: 1, green: 0.58, blue: 0.25))
}

/// Counts down by itself, with no help from the app.
struct Countdown: View {
    let to: Date
    var body: some View {
        Text(timerInterval: min(Date(), to)...to, countsDown: true).monospacedDigit().multilineTextAlignment(.trailing)
    }
}

/// Three rows, kept under the 160 points Apple allows.
struct WorkoutCardView<Clock: View, Steppers: View, Buttons: View>: View {
    let exercise: String
    let set: String
    let note: String
    let noteNow: Bool
    @ViewBuilder let clock: Clock // ClockLabel, inside a button
    @ViewBuilder let steppers: Steppers
    @ViewBuilder let buttons: Buttons
    private let c = Shades.light

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .center, spacing: 10) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(exercise).font(.system(size: 18, weight: .bold)).lineLimit(1).minimumScaleFactor(0.65)
                    HStack(spacing: 6) {
                        Text(set).foregroundStyle(c.dim).fixedSize()
                        if !note.isEmpty { Text(note).foregroundStyle(noteNow ? c.orange : c.blue).fontWeight(.bold).lineLimit(1).minimumScaleFactor(0.75) }
                    }
                    .font(.system(size: 14, weight: .medium))
                }
                Spacer(minLength: 0)
                clock
            }
            .padding(.horizontal, 4).padding(.bottom, 4)
            steppers
            buttons
        }
        .foregroundStyle(c.ink)
        .padding(.horizontal, 12).padding(.top, 11).padding(.bottom, 8)
    }
}

/// The rest counting down in blue, or how long the workout has taken. The tag on top is the rest timer's switch.
struct ClockLabel: View {
    let startedAt: Date
    let restEndsAt: Date? // nil when not resting
    let restOn: Bool
    private let c = Shades.light
    var body: some View {
        VStack(alignment: .trailing, spacing: 1) {
            HStack(spacing: 3) {
                Image(systemName: "timer").font(.system(size: 10, weight: .bold))
                Text(restOn ? "Rest On" : "Rest Off").font(.system(size: 11.5, weight: .bold)).lineLimit(1).fixedSize()
            }
            .foregroundStyle(restOn ? .white : c.dim).padding(.horizontal, 7).frame(height: 18)
            .background(restOn ? c.blue : c.soft, in: Capsule())
            Group {
                if let end = restEndsAt { Countdown(to: end).foregroundStyle(c.blue) } else { Text(startedAt, style: .timer).monospacedDigit().multilineTextAlignment(.trailing).foregroundStyle(c.ink) }
            }
            .font(.system(size: 22, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
        }
        .frame(width: 84, alignment: .trailing).contentShape(Rectangle())
    }
}

/// Every set is done.
struct AllDoneView<Buttons: View>: View {
    let total: Int
    let finished: Bool
    @ViewBuilder let button: Buttons
    var body: some View {
        VStack(spacing: 8) {
            Text(finished ? "Workout Finished" : "All \(total) Sets Done").font(.system(size: 20, weight: .bold))
            if finished { Text("It saves when you next open ForwardFit.").font(.system(size: 14, weight: .medium)).foregroundStyle(Shades.light.dim) }
            button
        }
        .foregroundStyle(Shades.light.ink).frame(maxWidth: .infinity)
        .padding(.horizontal, 12).padding(.vertical, 14)
    }
}

// The gaps between buttons are part of the buttons, because a tap that misses them opens the app.
struct CardButtonLabel: View {
    let text: String
    let color: Color
    var ink = Color.white
    var body: some View {
        Text(text).font(.system(size: 15, weight: .bold)).foregroundStyle(ink).lineLimit(1).minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, minHeight: 38).background(color, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .padding(4).contentShape(Rectangle())
    }
}

struct StepLabel: View {
    let plus: Bool
    let shades: Shades
    var body: some View {
        Image(systemName: plus ? "plus" : "minus").font(.system(size: 15, weight: .bold)).foregroundStyle(shades.ink)
            .frame(width: 40, height: 34).background(shades.soft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
            .padding(4).contentShape(Rectangle())
    }
}

/// minus, the number, plus
struct StepperRow<Minus: View, Plus: View>: View {
    let value: String
    let unit: String
    @ViewBuilder let minus: Minus
    @ViewBuilder let plus: Plus
    var body: some View {
        HStack(spacing: 0) {
            minus
            (Text(value).font(.system(size: 20, weight: .bold)) + Text(" " + unit).font(.system(size: 13, weight: .semibold))).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity)
            plus
        }
        .frame(maxWidth: .infinity)
    }
    static func number(_ n: Double) -> String { return n == n.rounded() ? String(Int(n)) : String(n) }
}

struct RunClock: View {
    let start: Date
    let paused: Double?
    var body: some View {
        if let s = paused { Text(RunCardView.clock(s)).monospacedDigit() } else { Text(start, style: .timer).monospacedDigit() }
    }
}

struct RunCardView: View {
    let distance: Double
    let unit: String
    let pace: Int?
    let clockStart: Date
    let pausedAt: Double?
    let lost: Bool // the app stopped recording
    var shades = Shades.light

    static func clock(_ seconds: Double) -> String {
        let s = Int(seconds)
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Image(systemName: "figure.run").font(.system(size: 12, weight: .bold)).foregroundStyle(shades.orange)
                Text(lost ? "Open ForwardFit to Continue" : pausedAt == nil ? "Running" : "Paused")
                Spacer()
                Text("ForwardFit")
            }
            .font(.system(size: 13, weight: .semibold)).foregroundStyle(shades.dim)
            HStack(alignment: .lastTextBaseline, spacing: 10) {
                stat(String(format: "%.2f", distance), unit == "mi" ? "Miles" : "Km", size: distance >= 10 ? 32 : 40, align: .leading)
                VStack(alignment: .center, spacing: 0) {
                    if lost { Text("--:--").font(.system(size: 28, weight: .bold)) } else { RunClock(start: clockStart, paused: pausedAt).font(.system(size: distance >= 10 ? 24 : 28, weight: .bold)).multilineTextAlignment(.center).lineLimit(1).minimumScaleFactor(0.6) }
                    Text("Time").font(.system(size: 13, weight: .semibold)).foregroundStyle(shades.dim)
                }
                .frame(maxWidth: .infinity)
                stat(pace.map { RunCardView.clock(Double($0)) } ?? "--:--", unit == "mi" ? "Per Mile" : "Per Km", size: 28, align: .trailing)
            }
        }
        .foregroundStyle(shades.ink)
        .padding(.horizontal, 16).padding(.vertical, 14)
    }

    private func stat(_ value: String, _ label: String, size: CGFloat, align: HorizontalAlignment) -> some View {
        VStack(alignment: align, spacing: 0) {
            Text(value).font(.system(size: size, weight: .bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
            Text(label).font(.system(size: 13, weight: .semibold)).foregroundStyle(shades.dim)
        }
        .frame(maxWidth: .infinity, alignment: align == .leading ? .leading : .trailing)
    }
}
