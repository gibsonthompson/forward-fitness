// Turns raw GPS points into distance, moving time, pace and splits. No phone APIs in here:
// src/services/location.js supplies the points. They can arrive late, in one batch, after the phone was locked.

const MAX_ACCURACY_M = 30 // a worse fix than this is noise
const MAX_SPEED = 9 // m/s, about a 3:00 mile. Faster is a GPS jump or a car
const MIN_SPEED = 0.6 // m/s. Slower than this is standing still
const MIN_STEP_M = 4 // smaller steps are GPS jitter
const LONG_GAP_S = 20 // the phone was locked or lost signal
const MAX_ALT_ACCURACY_M = 20
const CLIMB_STEP_M = 3 // rises smaller than this are altitude noise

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

/**
 * Add one fix. point = { lat, lon, t (ms), acc, alt?, altAcc? }. ios/App/App/RunTally.swift follows the
 * same rules so the spoken updates match the screen. Change both together.
 * Returns the same track when the fix isn't usable. */
export function addPoint(track, point) {
  if (!Number.isFinite(point.t) || point.t < track.startedAt || point.t < (track.resumedAt || 0)) return track // before the start, or during a pause
  if (track.pausedAt && point.t >= track.pausedAt) return track // a late point from before the pause still counts
  if (![point.lat, point.lon, point.t].every(Number.isFinite) || !(point.acc <= MAX_ACCURACY_M)) return track
  const p = { lat: Math.round(point.lat * 1e6) / 1e6, lon: Math.round(point.lon * 1e6) / 1e6, t: Math.round(point.t) }
  if (Number.isFinite(point.alt) && point.altAcc <= MAX_ALT_ACCURACY_M) p.alt = Math.round(point.alt * 10) / 10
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

/** Running totals at each point: distance (m), moving time (s), smoothed altitude (m or null). Counted like addPoint does. */
function walk(points) {
  const out = []
  let d = 0, s = 0
  points.forEach((p, i) => {
    if (i && !p.brk) {
      const step = haversine(points[i - 1], p), dt = (p.t - points[i - 1].t) / 1000
      d += step; s += p.slow ? Math.min(dt, step / 1.4) : dt
    }
    out.push({ d, s, alt: null })
  })
  // Average the altitude over about 60 m of running.
  let a = 0, b = 0, sum = 0, n = 0
  for (let i = 0; i < out.length; i++) {
    while (b < out.length && out[b].d <= out[i].d + 30) { if (points[b].alt != null) { sum += points[b].alt; n += 1 } b += 1 }
    while (out[a].d < out[i].d - 30) { if (points[a].alt != null) { sum -= points[a].alt; n -= 1 } a += 1 }
    if (n) out[i].alt = sum / n
  }
  return out
}

/** Metres climbed. Null when the phone gave no altitude. */
export function climbM(points) {
  const alts = walk(points).map((w) => w.alt).filter((x) => x != null)
  if (alts.length < 2) return null
  let up = 0, low = alts[0], high = alts[0]
  for (const x of alts) {
    if (x > high) high = x
    // Bank a climb once it's clearly over.
    if (high - x >= CLIMB_STEP_M) { if (high - low >= CLIMB_STEP_M) up += high - low; low = x; high = x }
    else if (x < low) { low = x; high = x }
  }
  if (high - low >= CLIMB_STEP_M) up += high - low
  return Math.round(up)
}

/** Up to n evenly spaced samples for the charts: d (m), alt (m or null), pace (s per km). Null for very short runs. */
export function runProfile(points, n = 60) {
  const w = walk(points)
  const total = w.length ? w[w.length - 1].d : 0
  if (total < 400) return null
  const size = Math.max(total / n, 50), count = Math.floor(total / size)
  const d = [], alt = [], pace = []
  let i = 0
  const timeAt = (m) => { // moving time at a distance, between the two points around it
    while (i < w.length - 1 && w[i].d < m) i += 1
    const q = w[i], p = w[Math.max(0, i - 1)]
    return q.d > p.d ? p.s + (q.s - p.s) * Math.max(0, Math.min(1, (m - p.d) / (q.d - p.d))) : q.s
  }
  let before = 0
  for (let k = 1; k <= count; k++) {
    const s = timeAt(k * size)
    d.push(Math.round(k * size)); pace.push(Math.round((s - before) / (size / 1000)))
    alt.push(w[i].alt == null ? null : Math.round(w[i].alt * 10) / 10)
    before = s
  }
  return { d, alt: alt.some((x) => x != null) ? alt : null, pace }
}

const spokenTime = (total) => {
  const s = Math.max(0, Math.round(total)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  const part = (n, word) => (n ? n + ' ' + word + (n === 1 ? '' : 's') : '')
  return [part(h, 'hour'), part(m, 'minute'), part(sec, 'second')].filter(Boolean).join(' ') || '0 seconds'
}
/** What the voice says after each mile or km. RunTally.swift says the same thing with the phone locked. */
export function splitSpeech(track) {
  const n = track.splits.length, mi = track.unitM > 1200
  const total = track.splits.reduce((a, b) => a + b, 0), last = track.splits[n - 1]
  const unit = mi ? 'mile' : 'kilometer'
  let text = n + ' ' + unit + (n === 1 ? '' : 's') + '. Time, ' + spokenTime(total) + '.'
  if (n > 1) text += ' Last ' + unit + ', ' + spokenTime(last) + '. Average, ' + spokenTime(total / n) + '.'
  return text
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
  const profile = runProfile(track.points)
  return {
    startedAt: track.startedAt,
    endedAt: track.points.length ? Math.max(track.points[track.points.length - 1].t, track.pausedAt || 0) : now,
    points: track.points, // for Apple Health. Never saved with the run
    climbM: climbM(track.points),
    distanceM: Math.round(track.distanceM),
    durationS: Math.round(track.movingS),
    route: track.points.length > 1 ? encodePolyline(track.points) : null,
    splits: { unit_m: track.unitM, seconds: track.splits, elapsed_s: Math.round(elapsedS(track, now)), moving_s: Math.round(track.movingS), distance_m: Math.round(track.distanceM), profile },
    gapS: Math.round(track.gapS),
  }
}
