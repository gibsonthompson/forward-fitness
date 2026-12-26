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
    private lazy var log: PointLog = {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return PointLog(url: folder.appendingPathComponent("run-points.csv"))
    }()

    override func load() {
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
            self.askedPrecise = false
            let m = self.manager ?? self.makeManager()
            self.running = true
            self.begin(m)
            call.resolve(["continued": continued])
        }
    }

    /// Recording keeps going with the phone locked. When it's off (before the start, or paused), iOS may
    /// put the app to sleep, so a forgotten paused run doesn't drain the battery.
    @objc func setRecording(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.recording = on
            self.applyBackground()
            call.resolve()
        }
    }

    @objc func pull(_ call: CAPPluginCall) {
        let after = call.getDouble("after") ?? 0
        DispatchQueue.main.async {
            // Rows of numbers instead of objects, since a long locked run hands over thousands at once.
            call.resolve(["points": self.log.points(after: after).map { [$0.t, $0.lat, $0.lon, $0.acc] }])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.running = false
            self.recording = false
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

    private func makeManager() -> CLLocationManager {
        let m = CLLocationManager()
        m.activityType = .fitness
        m.desiredAccuracy = kCLLocationAccuracyBest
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
            log.append(RunPoint(t: (l.timestamp.timeIntervalSince1970 * 1000).rounded(), lat: l.coordinate.latitude, lon: l.coordinate.longitude, acc: l.horizontalAccuracy))
        }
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
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
}
