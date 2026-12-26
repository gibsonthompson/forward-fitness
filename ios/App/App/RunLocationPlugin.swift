import Capacitor
import CoreLocation
import UIKit

/// Records GPS during a run, including with the phone locked. The web side is src/services/location.js.
/// It keeps the points itself, because iOS can freeze the web page while the phone is locked. The page
/// is only told that there are new ones, and asks for everything it hasn't seen.
@objc(RunLocationPlugin)
class RunLocationPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    let identifier = "RunLocationPlugin"
    let jsName = "RunLocation"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pull", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    // Everything below is used on the main thread only.
    private var manager: CLLocationManager?
    private var running = false
    private var recording = false
    private var askedPrecise = false
    private var tally: RunTally?
    private var smoother = PointSmoother()
    private var speaks = false
    private lazy var voice = RunVoice()
    private let cards = OneAtATime()
    private var cardClock: (unit: String, start: Double)? // for the lock screen card, while recording
    private var cardSentAt = Date.distantPast
    private lazy var log: PointLog = {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return PointLog(url: folder.appendingPathComponent("run-points.csv"))
    }()

    override func load() {
        // Left over from a run the app was closed in the middle of. The page brings it back if it reopens.
        if #available(iOS 17.0, *) { cards.run { await LiveCards.endRun() } }
        NotificationCenter.default.addObserver(self, selector: #selector(cameBack), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    @objc private func cameBack() {
        if running { notifyListeners("points", data: [:]) }
    }

    /// after: time of the last point the page has. Leave it out for a new run, which forgets the old points.
    /// Returns continued: true when a run was already being recorded, for example if the page reloaded.
    @objc func start(_ call: CAPPluginCall) {
        let after = call.getDouble("after")
        DispatchQueue.main.async {
            let continued = self.running && self.recording
            if after == nil { self.log.clear() }
            if !continued { self.smoother = PointSmoother() }
            self.askedPrecise = false
            let m = self.manager ?? self.makeManager()
            self.running = true
            self.begin(m)
            call.resolve(["continued": continued])
        }
    }

    /// Recording keeps going with the phone locked. When it's off (before the start, or paused), iOS may
    /// put the app to sleep, so a forgotten paused run doesn't drain the battery.
    /// voice: say each mile or km. track: where the page has counted to.
    @objc func setRecording(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        let speaks = call.getBool("voice") ?? false
        let track = call.getObject("track")
        let card = call.getObject("card")
        DispatchQueue.main.async {
            // If the page reloaded mid-run, this count is ahead of the page's, so keep it.
            if on, !self.recording || self.tally == nil { self.tally = track.flatMap { RunTally($0) } }
            if !on { self.tally = nil }
            self.speaks = speaks
            self.startCard(card, paused: !on)
            self.recording = on
            self.applyBackground()
            call.resolve()
        }
    }

    @objc func pull(_ call: CAPPluginCall) {
        let after = call.getDouble("after") ?? 0
        DispatchQueue.main.async {
            // Rows of numbers instead of objects, since a long locked run hands over thousands at once.
            call.resolve(["points": self.log.points(after: after).map { p in [p.t, p.lat, p.lon, p.acc] + (p.alt.map { [$0] } ?? []) }])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.running = false
            self.recording = false
            self.tally = nil
            self.voice.stop()
            self.cardClock = nil
            if #available(iOS 17.0, *) { self.cards.run { await LiveCards.endRun() } }
            self.applyBackground()
            self.manager?.stopUpdatingLocation()
            call.resolve()
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.log.clear()
            call.resolve()
        }
    }

    /// card: what the page shows right now. The clock ticks on the card by itself.
    private func startCard(_ o: [String: Any]?, paused: Bool) {
        func num(_ k: String) -> Double { return (o?[k] as? NSNumber)?.doubleValue ?? 0 }
        guard let o = o, let unit = o["unit"] as? String else { cardClock = nil; return }
        cardClock = (unit, num("clockStart"))
        // After a reload mid-run, this count is ahead of the page's.
        sendCard(distanceM: max(num("distanceM"), tally?.distanceM ?? 0), movingS: max(num("movingS"), tally?.movingS ?? 0), pausedAt: paused ? num("elapsedS") : nil)
    }

    private func sendCard(distanceM: Double, movingS: Double, pausedAt: Double?) {
        guard #available(iOS 17.0, *), let c = cardClock else { return }
        cardSentAt = Date()
        let distance = distanceM / (c.unit == "mi" ? 1609.344 : 1000)
        let pace = distanceM >= 50 && movingS > 0 ? Int((movingS / distance).rounded()) : nil
        let state = RunAttributes.ContentState(distance: (distance * 100).rounded(.down) / 100, pace: pace.flatMap { $0 < 3600 ? $0 : nil }, clockStart: Date(timeIntervalSince1970: c.start / 1000), pausedAt: pausedAt)
        cards.run { await LiveCards.showRun(state, unit: c.unit) }
    }

    private func makeManager() -> CLLocationManager {
        let m = CLLocationManager()
        m.activityType = .fitness
        m.desiredAccuracy = kCLLocationAccuracyBestForNavigation // also uses the motion sensors. Costs some battery
        m.distanceFilter = kCLDistanceFilterNone
        m.pausesLocationUpdatesAutomatically = false // or iOS stops for good at a long red light
        m.showsBackgroundLocationIndicator = true
        manager = m
        m.delegate = self
        return m
    }

    private func applyBackground() {
        // Setting this without the background mode in Info.plist crashes the app.
        let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
        manager?.allowsBackgroundLocationUpdates = running && recording && modes.contains("location")
    }

    private func begin(_ m: CLLocationManager) {
        switch m.authorizationStatus {
        case .notDetermined:
            m.requestWhenInUseAuthorization() // the answer arrives in locationManagerDidChangeAuthorization
        case .authorizedWhenInUse, .authorizedAlways:
            applyBackground()
            m.startUpdatingLocation()
            if m.accuracyAuthorization == .reducedAccuracy { askForPrecise(m) }
        default:
            problem("denied")
        }
    }

    private func askForPrecise(_ m: CLLocationManager) {
        if askedPrecise { return }
        askedPrecise = true
        m.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "Run") { [weak self] _ in
            DispatchQueue.main.async {
                if m.accuracyAuthorization == .reducedAccuracy { self?.problem("imprecise") }
            }
        }
    }

    private func problem(_ kind: String) {
        notifyListeners("problem", data: ["kind": kind])
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if running && manager.authorizationStatus != .notDetermined { begin(manager) }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard running else { return }
        for l in locations where l.horizontalAccuracy >= 0 { // negative means the fix isn't valid
            let trusted = l.verticalAccuracy > 0 && l.verticalAccuracy <= 20
            let raw = RunPoint(t: (l.timestamp.timeIntervalSince1970 * 1000).rounded(), lat: l.coordinate.latitude, lon: l.coordinate.longitude, acc: l.horizontalAccuracy, alt: trusted ? (l.altitude * 10).rounded() / 10 : nil)
            // Negative means iOS doesn't know.
            guard let p = smoother.add(raw, speed: l.speed >= 0 ? l.speed : nil, course: l.course >= 0 && l.courseAccuracy >= 0 ? l.course : nil, speedAcc: l.speedAccuracy >= 0 ? l.speedAccuracy : nil) else { continue }
            log.append(p)
            if recording, tally?.add(p) == true, speaks, let t = tally { voice.say(t.speech) }
        }
        if recording, let t = tally, Date().timeIntervalSince(cardSentAt) >= 5 { sendCard(distanceM: t.distanceM, movingS: t.movingS, pausedAt: nil) }
        // No need to wake a page nobody can see. cameBack() tells it when they return.
        if UIApplication.shared.applicationState != .background { notifyListeners("points", data: [:]) }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // Anything else is a short loss of signal, and iOS keeps trying.
        if (error as? CLError)?.code == .denied { problem("denied") }
    }
}

/// The web view, plus the plugins that live in this app instead of a package.
class AppViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(RunLocationPlugin())
        bridge?.registerPluginInstance(LiveCardPlugin())
        bridge?.registerPluginInstance(HealthPlugin())
        bridge?.registerPluginInstance(SocialPlugin())
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
}
