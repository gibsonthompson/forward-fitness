import Capacitor
import CoreLocation
import HealthKit

/// Apple Health: saves runs and lifting workouts, and reads runs recorded by the watch or other apps.
/// The web side is src/services/health.js. All times are milliseconds since 1970.
@objc(HealthPlugin)
class HealthPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "HealthPlugin"
    let jsName = "Health"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "runs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "route", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()
    private let distanceType = HKQuantityType(.distanceWalkingRunning)
    private let energyType = HKQuantityType(.activeEnergyBurned)
    private let heartType = HKQuantityType(.heartRate)
    private let routeType = HKSeriesType.workoutRoute()
    private var saved: Set<HKSampleType> { [.workoutType(), distanceType, energyType, routeType] }
    private var read: Set<HKObjectType> { [.workoutType(), distanceType, heartType, routeType] }

    private func canSave(_ type: HKSampleType) -> Bool { store.authorizationStatus(for: type) == .sharingAuthorized }
    private func date(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }
    private func ms(_ date: Date) -> Double { (date.timeIntervalSince1970 * 1000).rounded() }

    /// Apple shows its own screen the first time. It never says whether reading was allowed, only saving.
    @objc func ask(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["save": false]); return }
        Task {
            do {
                try await store.requestAuthorization(toShare: saved, read: read)
                call.resolve(["save": canSave(.workoutType())])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["save": HKHealthStore.isHealthDataAvailable() && canSave(.workoutType())])
    }

    /// { id, kind: "run" or "lift", start, end, name?, kcal?, pauses: [[from, to]], pieces: [[from, to, metres]], points: [{ lat, lon, t, alt? }] }
    @objc func save(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let from = call.getDouble("start"), let to = call.getDouble("end"), to > from else { call.reject("bad workout"); return }
        guard HKHealthStore.isHealthDataAvailable(), canSave(.workoutType()) else { call.resolve(["saved": false]); return }
        let start = date(from), end = date(to)
        let run = call.getString("kind") == "run"
        let name = call.getString("name"), kcal = call.getDouble("kcal") ?? 0
        let numbers = { (key: String) -> [[Double]] in (call.getArray(key) ?? []).compactMap { ($0 as? [Any])?.compactMap { ($0 as? NSNumber)?.doubleValue } } }
        let pauses = numbers("pauses"), pieces = numbers("pieces")
        let points = (call.getArray("points") ?? []).compactMap { $0 as? [String: Any] }
        let tag: [String: Any] = [HKMetadataKeyExternalUUID: id]
        let inside = { (d: Date) in min(max(d, start), end) }

        Task {
            do {
                try await erase(id) // saving the same one again replaces it
                let config = HKWorkoutConfiguration()
                config.activityType = run ? .running : .traditionalStrengthTraining
                config.locationType = run ? .outdoor : .indoor
                let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
                try await builder.beginCollection(at: start)

                var samples: [HKSample] = []
                if canSave(distanceType) {
                    for p in pieces where p.count == 3 && p[2] > 0 {
                        let a = inside(date(p[0])), b = inside(date(p[1]))
                        if b > a { samples.append(HKQuantitySample(type: distanceType, quantity: HKQuantity(unit: .meter(), doubleValue: p[2]), start: a, end: b, metadata: tag)) }
                    }
                }
                if canSave(energyType), kcal > 0 {
                    samples.append(HKQuantitySample(type: energyType, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: start, end: end, metadata: tag))
                }
                if !samples.isEmpty { try await builder.addSamples(samples) }

                var events: [HKWorkoutEvent] = []
                for p in pauses where p.count == 2 {
                    let a = inside(date(p[0])), b = inside(date(p[1]))
                    guard b > a else { continue }
                    events.append(HKWorkoutEvent(type: .pause, dateInterval: DateInterval(start: a, duration: 0), metadata: nil))
                    events.append(HKWorkoutEvent(type: .resume, dateInterval: DateInterval(start: b, duration: 0), metadata: nil))
                }
                if !events.isEmpty { try await builder.addWorkoutEvents(events) }

                var about = tag
                if let name, !name.isEmpty { about[HKMetadataKeyWorkoutBrandName] = name }
                try await builder.addMetadata(about)
                try await builder.endCollection(at: end)
                guard let workout = try await builder.finishWorkout() else { call.resolve(["saved": false]); return }

                let places = points.compactMap { p -> CLLocation? in
                    guard let lat = (p["lat"] as? NSNumber)?.doubleValue, let lon = (p["lon"] as? NSNumber)?.doubleValue, let t = (p["t"] as? NSNumber)?.doubleValue else { return nil }
                    let alt = (p["alt"] as? NSNumber)?.doubleValue
                    return CLLocation(coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lon), altitude: alt ?? 0, horizontalAccuracy: 10, verticalAccuracy: alt == nil ? -1 : 10, timestamp: date(t))
                }
                // The run is already saved, so a problem with the map alone isn't a failure.
                if run, places.count > 1, canSave(routeType) {
                    let route = HKWorkoutRouteBuilder(healthStore: store, device: .local())
                    do {
                        try await route.insertRouteData(places)
                        _ = try await route.finishRoute(with: workout, metadata: tag)
                    } catch { CAPLog.print("health route", error) }
                }
                call.resolve(["saved": true])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    /// Removes something this app saved. Apple never lets an app delete anything else.
    @objc func remove(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), HKHealthStore.isHealthDataAvailable() else { call.resolve(); return }
        Task {
            do { try await erase(id); call.resolve() } catch { call.reject(error.localizedDescription) }
        }
    }

    private func erase(_ id: String) async throws {
        let ours = NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeyExternalUUID, allowedValues: [id]),
            HKQuery.predicateForObjects(from: .default())
        ])
        for type in saved where canSave(type) {
            do { _ = try await store.deleteObjects(of: type, predicate: ours) } catch let e as HKError where e.code == .errorNoData { /* nothing to delete */ }
        }
    }

    /// Runs since a time that didn't come from this app.
    @objc func runs(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(["runs": []]); return }
        let since = HKQuery.predicateForSamples(withStart: date(call.getDouble("since") ?? 0), end: nil, options: .strictStartDate)
        let running = HKQuery.predicateForWorkouts(with: .running)
        Task {
            do {
                let found = try await samples(.workoutType(), NSCompoundPredicate(andPredicateWithSubpredicates: [since, running])).compactMap { $0 as? HKWorkout }
                var out: [[String: Any]] = []
                for w in found where w.sourceRevision.source != .default() {
                    var r: [String: Any] = ["id": w.uuid.uuidString, "start": ms(w.startDate), "end": ms(w.endDate), "duration": w.duration, "source": w.sourceRevision.source.name, "bundle": w.sourceRevision.source.bundleIdentifier]
                    let watch = w.device?.model == "Watch" || w.sourceRevision.productType?.hasPrefix("Watch") == true
                    r["watch"] = watch
                    if let d = await total(w) { r["distance"] = d }
                    if let h = await heart(w) { r["hr"] = h }
                    if let up = (w.metadata?[HKMetadataKeyElevationAscended] as? HKQuantity)?.doubleValue(for: .meter()) { r["climb"] = up }
                    out.append(r)
                }
                call.resolve(["runs": out])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    /// The path of one run, or no points when it was indoors.
    @objc func route(_ call: CAPPluginCall) {
        guard let id = UUID(uuidString: call.getString("id") ?? "") else { call.resolve(["points": []]); return }
        Task {
            do {
                guard let workout = try await samples(.workoutType(), HKQuery.predicateForObject(with: id)).first as? HKWorkout else { call.resolve(["points": []]); return }
                var all: [CLLocation] = []
                for case let route as HKWorkoutRoute in try await samples(routeType, HKQuery.predicateForObjects(from: workout)) { all += try await places(route) }
                all.sort { $0.timestamp < $1.timestamp }
                call.resolve(["points": all.map { p -> [String: Any] in
                    ["lat": p.coordinate.latitude, "lon": p.coordinate.longitude, "t": ms(p.timestamp), "acc": p.horizontalAccuracy, "alt": p.altitude, "altAcc": p.verticalAccuracy > 0 ? p.verticalAccuracy : 999]
                }])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    private func samples(_ type: HKSampleType, _ predicate: NSPredicate) async throws -> [HKSample] {
        try await withCheckedThrowingContinuation { next in
            let oldest = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
            store.execute(HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: [oldest]) { _, found, error in
                if let error { next.resume(throwing: error) } else { next.resume(returning: found ?? []) }
            })
        }
    }

    private func total(_ w: HKWorkout) async -> Double? {
        if #available(iOS 16.0, *), let sum = w.statistics(for: distanceType)?.sumQuantity() { return sum.doubleValue(for: .meter()) }
        return w.totalDistance?.doubleValue(for: .meter())
    }

    /// Average beats per minute, from the workout itself or from any watch worn during it.
    private func heart(_ w: HKWorkout) async -> Double? {
        let bpm = HKUnit.count().unitDivided(by: .minute())
        if #available(iOS 16.0, *), let avg = w.statistics(for: heartType)?.averageQuantity() { return avg.doubleValue(for: bpm) }
        let during = HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: .strictStartDate)
        return await withCheckedContinuation { next in
            store.execute(HKStatisticsQuery(quantityType: heartType, quantitySamplePredicate: during, options: .discreteAverage) { _, stats, _ in
                next.resume(returning: stats?.averageQuantity()?.doubleValue(for: bpm))
            })
        }
    }

    private func places(_ route: HKWorkoutRoute) async throws -> [CLLocation] {
        try await withCheckedThrowingContinuation { next in
            var all: [CLLocation] = []
            var over = false
            store.execute(HKWorkoutRouteQuery(route: route) { _, batch, done, error in
                if over { return }
                if let error { over = true; next.resume(throwing: error); return }
                all += batch ?? []
                if done { over = true; next.resume(returning: all) }
            })
        }
    }
}
