import SwiftUI

// How the cards look. No ActivityKit in here, so they can be drawn and checked on a Mac.

enum CardStyle {
    static let background = Color(red: 0.043, green: 0.071, blue: 0.125)
    static let blue = Color(red: 0.17, green: 0.51, blue: 0.96)
    static let orange = Color(red: 0.98, green: 0.45, blue: 0.09)
    static let dim = Color.white.opacity(0.62)
}

/// Counts down by itself, with no help from the app.
struct Countdown: View {
    let to: Date
    var body: some View {
        Text(timerInterval: min(Date(), to)...to, countsDown: true).monospacedDigit().multilineTextAlignment(.trailing)
    }
}

struct WorkoutCardView<Buttons: View>: View {
    let name: String
    let startedAt: Date
    let exercise: String
    let set: String
    let detail: String
    let done: Int
    let total: Int
    let restEndsAt: Date? // nil when not resting
    @ViewBuilder let buttons: Buttons

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Image(systemName: "dumbbell.fill").font(.system(size: 11, weight: .bold)).foregroundStyle(CardStyle.blue)
                Text(name).lineLimit(1)
                Spacer(minLength: 8)
                Text("\(done) of \(total) Sets").monospacedDigit().fixedSize()
            }
            .font(.system(size: 13, weight: .semibold)).foregroundStyle(CardStyle.dim)
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(exercise).font(.system(size: 20, weight: .bold)).lineLimit(1).minimumScaleFactor(0.62)
                    Text([set, detail].filter { !$0.isEmpty }.joined(separator: ", ")).font(.system(size: 15, weight: .medium)).foregroundStyle(CardStyle.dim).lineLimit(1).minimumScaleFactor(0.8)
                }
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: 0) {
                    Text(restEndsAt == nil ? "Time" : "Rest").font(.system(size: 12, weight: .semibold)).foregroundStyle(restEndsAt == nil ? CardStyle.dim : CardStyle.blue)
                    Group {
                        if let end = restEndsAt { Countdown(to: end) } else { Text(startedAt, style: .timer).monospacedDigit().multilineTextAlignment(.trailing) }
                    }
                    .font(.system(size: 28, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
                }
                .frame(width: 92, alignment: .trailing)
            }
            buttons
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16).padding(.vertical, 13)
    }
}

struct CardButtonLabel: View {
    let text: String
    let color: Color
    var body: some View {
        Text(text).font(.system(size: 15, weight: .bold)).foregroundStyle(.white).lineLimit(1)
            .frame(maxWidth: .infinity, minHeight: 38).background(color, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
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

    static func clock(_ seconds: Double) -> String {
        let s = Int(seconds)
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Image(systemName: "figure.run").font(.system(size: 12, weight: .bold)).foregroundStyle(CardStyle.orange)
                Text(lost ? "Open ForwardFit to Continue" : pausedAt == nil ? "Running" : "Paused")
                Spacer()
                Text("ForwardFit")
            }
            .font(.system(size: 13, weight: .semibold)).foregroundStyle(CardStyle.dim)
            HStack(alignment: .lastTextBaseline, spacing: 10) {
                stat(String(format: "%.2f", distance), unit == "mi" ? "Miles" : "Km", size: distance >= 10 ? 32 : 40, align: .leading)
                VStack(alignment: .center, spacing: 0) {
                    if lost { Text("--:--").font(.system(size: 28, weight: .bold)) } else { RunClock(start: clockStart, paused: pausedAt).font(.system(size: distance >= 10 ? 24 : 28, weight: .bold)).multilineTextAlignment(.center).lineLimit(1).minimumScaleFactor(0.6) }
                    Text("Time").font(.system(size: 13, weight: .semibold)).foregroundStyle(CardStyle.dim)
                }
                .frame(maxWidth: .infinity)
                stat(pace.map { RunCardView.clock(Double($0)) } ?? "--:--", unit == "mi" ? "Per Mile" : "Per Km", size: 28, align: .trailing)
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16).padding(.vertical, 14)
    }

    private func stat(_ value: String, _ label: String, size: CGFloat, align: HorizontalAlignment) -> some View {
        VStack(alignment: align, spacing: 0) {
            Text(value).font(.system(size: size, weight: .bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
            Text(label).font(.system(size: 13, weight: .semibold)).foregroundStyle(CardStyle.dim)
        }
        .frame(maxWidth: .infinity, alignment: align == .leading ? .leading : .trailing)
    }
}
