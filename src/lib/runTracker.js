// Turns raw GPS points into distance, moving time, pace and splits. No phone APIs in here:
// src/services/location.js supplies the points. They can arrive late, in one batch, after the phone was locked.

const MAX_ACCURACY_M = 30 // a worse fix than this is noise
const MAX_SPEED = 9 // m/s, about a 3:00 mile. Faster is a GPS jump or a car
const MIN_SPEED = 0.6 // m/s. Slower than this is standing still
const MIN_STEP_M = 4 // smaller steps are GPS jitter
const LONG_GAP_S = 20 // the phone was locked or lost signal

export function haversine(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** unitM: metres per split, 1609.344 or 1000. */
export function newTrack(unitM, now) {
  return { v: 1, unitM, startedAt: now, pausedAt: null, pausedMs: 0, points: [], distanceM: 0, movingS: 0, splits: [], splitStartS: 0, gapS: 0, breakNext: false }
}

/** Add one fix. point = { lat, lon, t (ms), acc }. Returns the same track when the fix isn't usable. */
export function addPoint(track, point) {
  if (!Number.isFinite(point.t) || point.t < track.startedAt || point.t < (track.resumedAt || 0)) return track // before the start, or during a pause
  if (track.pausedAt && point.t >= track.pausedAt) return track // a late point from before the pause still counts
  if (![point.lat, point.lon, point.t].every(Number.isFinite) || !(point.acc <= MAX_ACCURACY_M)) return track
  const p = { lat: Math.round(point.lat * 1e6) / 1e6, lon: Math.round(point.lon * 1e6) / 1e6, t: Math.round(point.t) }
  const last = track.points[track.points.length - 1]
  if (!last || track.breakNext) {
    if (last) p.brk = 1 // don't draw or count a line across a pause
    return Object.assign({}, track, { points: track.points.concat([p]), breakNext: false })
  }
  const dt = (p.t - last.t) / 1000
  if (dt <= 0) return track
  const d = haversine(last, p)
  if (d < MIN_STEP_M) return track // wait until they've really moved, however long that takes
  const speed = d / dt
  if (speed > MAX_SPEED) {
    // One bad fix is dropped. If it keeps happening, they really are somewhere else, so start fresh from here.
    const bad = (track.bad || 0) + 1
    if (bad < 5) return Object.assign({}, track, { bad })
    return Object.assign({}, track, { bad: 0, points: track.points.concat([Object.assign(p, { brk: 1 })]) })
  }
  const next = Object.assign({}, track, { bad: 0, points: track.points.concat([p]) })
  if (speed < MIN_SPEED) {
    // They stood still, then took a step. The step counts, the waiting doesn't.
    p.slow = 1
    next.distanceM += d
    next.movingS += Math.min(dt, d / 1.4)
  } else {
    next.distanceM += d
    next.movingS += dt
    if (dt > LONG_GAP_S) next.gapS += dt
  }
  // Close every split this step crossed, sharing the step's time by distance.
  next.splits = track.splits.slice()
  const stepS = next.movingS - track.movingS
  while (next.distanceM >= (next.splits.length + 1) * track.unitM) {
    const edge = (next.splits.length + 1) * track.unitM
    const at = track.movingS + stepS * ((edge - track.distanceM) / d)
    next.splits.push(Math.round(at - next.splitStartS))
    next.splitStartS = at
  }
  return next
}

export function pause(track, now) {
  return track.pausedAt ? track : Object.assign({}, track, { pausedAt: now })
}
export function resume(track, now) {
  return track.pausedAt ? Object.assign({}, track, { pausedMs: track.pausedMs + (now - track.pausedAt), pausedAt: null, resumedAt: now, breakNext: true }) : track
}

/** Seconds on the run clock: everything except pauses the runner chose. */
export function elapsedS(track, now) {
  return Math.max(0, ((track.pausedAt || now) - track.startedAt - track.pausedMs) / 1000)
}

/** Seconds per km over the last 30 seconds of movement, or null when there isn't enough yet. */
export function currentPace(track, now) {
  const pts = track.points
  const last = pts[pts.length - 1]
  if (!last || track.pausedAt || now - last.t > 12000) return null
  let d = 0, i = pts.length - 1
  while (i > 0 && last.t - pts[i - 1].t <= 30000 && !pts[i].brk) { d += haversine(pts[i - 1], pts[i]); i -= 1 }
  const s = (last.t - pts[i].t) / 1000
  return d >= 20 && s >= 8 ? s / (d / 1000) : null
}

export function averagePace(track) {
  return track.distanceM >= 50 && track.movingS > 0 ? track.movingS / (track.distanceM / 1000) : null
}

/** Google's encoded polyline format, the usual way to store a route. */
export function encodePolyline(points) {
  let out = '', pLat = 0, pLon = 0
  const enc = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1
    let s = ''
    while (n >= 0x20) { s += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5 }
    return s + String.fromCharCode(n + 63)
  }
  for (const p of points) {
    const lat = Math.round(p.lat * 1e5), lon = Math.round(p.lon * 1e5)
    out += enc(lat - pLat) + enc(lon - pLon)
    pLat = lat; pLon = lon
  }
  return out
}

/** SVG path of the route, scaled to fit a box and right way up. Empty with fewer than 2 points. */
export function routePath(points, width, height, pad = 14) {
  if (!points || points.length < 2) return { d: '', start: null, end: null }
  const k = Math.cos((points[0].lat * Math.PI) / 180)
  const xs = points.map((p) => p.lon * k), ys = points.map((p) => p.lat)
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  // At least about 120 m across, so the first few steps don't fill the screen.
  const span = 0.0011
  const scale = Math.min((width - pad * 2) / Math.max(maxX - minX, span), (height - pad * 2) / Math.max(maxY - minY, span))
  const x = (i) => width / 2 + (xs[i] - (minX + maxX) / 2) * scale
  const y = (i) => height / 2 - (ys[i] - (minY + maxY) / 2) * scale
  const at = (i) => x(i).toFixed(1) + ' ' + y(i).toFixed(1)
  const n = points.length - 1
  return { d: points.map((p, i) => (i && !p.brk ? 'L' : 'M') + at(i)).join(''), start: { x: x(0), y: y(0) }, end: { x: x(n), y: y(n) } }
}

/** What gets saved with the run. */
export function finishTrack(track, now) {
  return {
    distanceM: Math.round(track.distanceM),
    durationS: Math.round(track.movingS),
    route: track.points.length > 1 ? encodePolyline(track.points) : null,
    splits: { unit_m: track.unitM, seconds: track.splits, elapsed_s: Math.round(elapsedS(track, now)) },
    gapS: Math.round(track.gapS),
  }
}
