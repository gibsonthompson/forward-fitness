import Foundation

/// Steadies GPS while running. Positions drift from side to side near trees and buildings, and counting
/// that zigzag makes a run read too long. The phone also measures speed and direction directly from the
/// satellites, and those drift far less, so this blends the two (a Kalman filter, one for each axis).
/// It runs before a fix is stored, so the page, the voice and the lock screen all count the same points.
struct PointSmoother {
    private struct Axis {
        var x: Double, v = 0.0 // metres, metres per second
        var p0: Double, p1 = 0.0, p2 = 16.0 // how unsure we are of each

        mutating func predict(_ dt: Double) {
            let q = 0.8 // m/s², how sharply a runner changes speed or direction
            x += v * dt
            p0 += 2 * dt * p1 + dt * dt * p2 + q * dt * dt * dt * dt / 4
            p1 += dt * p2 + q * dt * dt * dt / 2
            p2 += q * dt * dt
        }
        mutating func seePlace(_ z: Double, _ r: Double) {
            let e = z - x, d = p0 + r, k0 = p0 / d, k1 = p1 / d
            x += k0 * e; v += k1 * e
            p2 -= k1 * p1; p1 *= 1 - k0; p0 *= 1 - k0
        }
        mutating func seeSpeed(_ z: Double, _ r: Double) {
            let e = z - v, d = p2 + r, k0 = p1 / d, k1 = p2 / d
            x += k0 * e; v += k1 * e
            p0 -= k0 * p1; p1 *= 1 - k1; p2 *= 1 - k1
        }
    }

    private var origin: (lat: Double, lon: Double, k: Double)?
    private var east = Axis(x: 0, p0: 0), north = Axis(x: 0, p0: 0)
    private var t = 0.0
    private var strays = 0

    /// speed in m/s and course in degrees from north, nil when iOS doesn't trust them. speedAcc in m/s.
    /// Returns nil for a fix that can't be right.
    mutating func add(_ p: RunPoint, speed: Double?, course: Double?, speedAcc: Double?) -> RunPoint? {
        guard p.acc <= 50 else { return p } // too rough to learn from. The counting ignores it too
        guard let o = origin, p.t - t < 10000 else { return begin(p) } // the first fix, or signal was lost
        let dt = (p.t - t) / 1000
        if dt <= 0 { return nil }
        let x = (p.lon - o.lon) * o.k, y = (p.lat - o.lat) * PointSmoother.metresPerDegree
        var e = east, n = north
        e.predict(dt); n.predict(dt)
        // Far outside anything likely: skip it, unless it keeps happening.
        if hypot(x - e.x, y - n.x) > 25 + 4 * p.acc {
            strays += 1
            return strays >= 4 ? begin(p) : nil
        }
        strays = 0
        if let s = speed, let a = speedAcc, a <= 3 {
            let r = max(0.25, a) * max(0.25, a)
            if s < 0.4 { e.seeSpeed(0, r); n.seeSpeed(0, r) } else if let c = course {
                e.seeSpeed(s * sin(c * .pi / 180), r); n.seeSpeed(s * cos(c * .pi / 180), r)
            }
        }
        // Position errors last for many seconds, so one fix is worth less than its accuracy suggests.
        let r = pow(max(4, p.acc) * 2, 2)
        e.seePlace(x, r); n.seePlace(y, r)
        east = e; north = n; t = p.t
        return RunPoint(t: p.t, lat: o.lat + n.x / PointSmoother.metresPerDegree, lon: o.lon + e.x / o.k, acc: p.acc, alt: p.alt)
    }

    private static let metresPerDegree = 111195.0
    private mutating func begin(_ p: RunPoint) -> RunPoint {
        origin = (p.lat, p.lon, PointSmoother.metresPerDegree * cos(p.lat * .pi / 180))
        east = Axis(x: 0, p0: p.acc * p.acc); north = Axis(x: 0, p0: p.acc * p.acc)
        t = p.t; strays = 0
        return p
    }
}
