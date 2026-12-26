// Makes running routes. A real routing service (Geoapify, OpenStreetMap data) draws the streets.
// This picks the turning points, checks what comes back, and throws out bad routes.
// Lives outside api/ so Vercel doesn't publish it.
import { haversine, encodePolyline } from '../src/lib/runTracker.js'

const TRIES = 3 // per direction. Each one costs credits
const CLOSE = 0.1 // how far off the asked distance is still fine
const NEAR_M = 18 // two parts of a route this close are the same street
const STEP_M = 25
const BUSY = new Set(['motorway', 'trunk', 'primary'])
const QUIET = new Set(['residential', 'service_other', 'unclassified'])
export const BEARINGS = { north: 0, northeast: 45, east: 90, southeast: 135, south: 180, southwest: 225, west: 270, northwest: 315 }

/** The spot `m` metres from p, heading `deg` clockwise from north. */
export function away(p, m, deg) {
  const a = (deg * Math.PI) / 180, k = 111195
  return { lat: p.lat + (m * Math.cos(a)) / k, lon: p.lon + (m * Math.sin(a)) / (k * Math.cos((p.lat * Math.PI) / 180)) }
}

/** Where to turn. sizeM is the straight-line length, which streets always make longer. */
export function turns(start, shape, sizeM, deg) {
  if (shape === 'out_back') return [start, away(start, sizeM / 2, deg)]
  const side = sizeM / 3 // a triangle with the start at one corner
  return [start, away(start, side, deg - 30), away(start, side, deg + 30), start]
}

/** One route from the service: { points, distanceM, climb: [up, down], busy, quiet }. Null when there's no way through. */
export async function geoapify(points, key, get = fetch) {
  const q = new URLSearchParams({ waypoints: points.map((p) => p.lat.toFixed(5) + ',' + p.lon.toFixed(5)).join('|'), mode: 'walk', details: 'route_details,elevation', apiKey: key })
  const r = await get('https://api.geoapify.com/v1/routing?' + q, { signal: AbortSignal.timeout(12000) })
  if (r.status === 400 || r.status === 404) return null // no path between these spots, such as over water
  if (!r.ok) throw Object.assign(new Error('geoapify ' + r.status), { status: r.status })
  return readRoute(await r.json())
}

export function readRoute(body) {
  const f = body && body.features && body.features[0]
  if (!f || !f.geometry) return null
  const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates
  const legs = (f.properties && f.properties.legs) || []
  const pts = []
  lines.forEach((line, k) => {
    const h = (legs[k] && legs[k].elevation) || []
    line.forEach(([lon, lat], i) => {
      const last = pts[pts.length - 1]
      if (last && last.lat === lat && last.lon === lon) return
      pts.push(h.length === line.length && Number.isFinite(h[i]) ? { lat, lon, alt: h[i] } : { lat, lon })
    })
  })
  if (pts.length < 2) return null
  let known = 0, busy = 0, quiet = 0
  for (const s of legs.flatMap((l) => l.steps || [])) {
    if (!s.road_class || !(s.distance > 0)) continue
    known += s.distance
    if (BUSY.has(s.road_class)) busy += s.distance
    if (QUIET.has(s.road_class)) quiet += s.distance
  }
  return { points: pts, distanceM: lengthM(pts), busy: known ? busy / known : null, quiet: known ? quiet / known : null }
}

const lengthM = (pts) => pts.reduce((t, p, i) => (i ? t + haversine(pts[i - 1], p) : 0), 0)

/** Takes out dead ends: down a side street to a turning point and straight back. */
export function trimDeadEnds(pts) {
  const out = []
  for (const p of pts) {
    const back = out[out.length - 2]
    if (back && back.lat === p.lat && back.lon === p.lon) out.pop(); else out.push(p)
  }
  return out
}
function climbOf(pts) {
  const h = pts.map((p) => p.alt).filter(Number.isFinite)
  return h.length > 1 ? climbed(h) : null
}

/** Metres up. Rises under 3 m are noise in the height data. */
export function climbed(h) {
  let up = 0, low = h[0], high = h[0]
  for (const x of h) {
    if (x > high) high = x
    if (high - x >= 3) { if (high - low >= 3) up += high - low; low = x; high = x } else if (x < low) { low = x; high = x }
  }
  return Math.round(up + (high - low >= 3 ? high - low : 0))
}

/** Evenly spaced spots along a route, in metres, flat enough at this size for plain geometry. */
function spots(pts) {
  const k = 111195, c = Math.cos((pts[0].lat * Math.PI) / 180)
  const flat = pts.map((p) => [p.lon * k * c, p.lat * k])
  const out = [flat[0]]
  let need = STEP_M
  for (let i = 1; i < flat.length; i++) {
    let [ax, ay] = flat[i - 1]
    const [bx, by] = flat[i]
    let d = Math.hypot(bx - ax, by - ay)
    while (d >= need) { ax += ((bx - ax) * need) / d; ay += ((by - ay) * need) / d; out.push([ax, ay]); d -= need; need = STEP_M }
    need -= d
  }
  return out
}
const near = (a, b) => Math.abs(a[0] - b[0]) < NEAR_M && Math.abs(a[1] - b[1]) < NEAR_M

/** Share of a loop that runs the same street twice. The first and last bit always overlap, so they don't count. */
export function repeated(pts) {
  const s = spots(pts), skip = Math.min(10, Math.floor(s.length / 8))
  let hits = 0, n = 0
  for (let i = skip; i < s.length - skip; i++) {
    n += 1
    for (let j = 0; j < s.length; j++) if (Math.abs(i - j) > 6 && near(s[i], s[j])) { hits += 1; break }
  }
  return n ? hits / n : 0
}
function sameRoute(a, b) {
  const x = spots(a), y = spots(b)
  return x.filter((p) => y.some((q) => near(p, q))).length / x.length > 0.7
}

/**
 * Up to 3 checked routes. want: { distanceM, shape: 'loop' | 'out_back', hills: 'flat' | 'any' | 'hilly', quiet, direction }.
 * draw(points): asks the routing service.
 */
export async function makeRoutes(start, want, draw, spin = Math.random() * 360) {
  const facing = BEARINGS[want.direction]
  const headings = facing == null ? [spin, spin + 120, spin + 240] : [facing, facing - 35, facing + 35]
  const one = async (deg) => {
    let size = want.distanceM / 1.3, best = null
    for (let t = 0; t < TRIES; t++) {
      const r = await draw(turns(start, want.shape, size, deg))
      if (!r) { size *= 0.8; continue }
      const points = want.shape === 'out_back' ? r.points.concat(r.points.slice(0, -1).reverse()) : trimDeadEnds(r.points)
      const route = { points, distanceM: lengthM(points), climbM: climbOf(points), busy: r.busy, quiet: r.quiet, repeats: want.shape === 'out_back' ? 0 : points.length > 2 ? repeated(points) : 1 }
      const off = Math.abs(route.distanceM - want.distanceM) / want.distanceM
      const safe = route.busy == null || route.busy <= (want.quiet ? 0.05 : 0.2)
      const miss = Math.max(0, off - CLOSE) * 2 + Math.max(0, route.repeats - 0.3)
      // A near miss is kept in case nothing better turns up. A busy road never is.
      if (safe && off <= 0.25 && route.repeats <= 0.6 && (!best || miss < best.miss)) best = { ...route, miss }
      if (safe && !miss) break
      if (off > CLOSE) size *= Math.min(1.8, Math.max(0.5, want.distanceM / Math.max(route.distanceM, 1)))
      if (!safe || route.repeats > 0.3) deg += 25
    }
    return best
  }
  const settled = await Promise.allSettled(headings.map(one))
  const found = settled.filter((s) => s.status === 'fulfilled' && s.value).map((s) => s.value)
  const good = found.some((r) => !r.miss) ? found.filter((r) => !r.miss) : found
  if (!good.length && settled.some((s) => s.status === 'rejected')) throw settled.find((s) => s.status === 'rejected').reason
  const perKm = (r) => (r.climbM == null ? 0 : r.climbM / r.distanceM)
  if (want.hills === 'flat') good.sort((a, b) => perKm(a) - perKm(b))
  else if (want.hills === 'hilly') good.sort((a, b) => perKm(b) - perKm(a))
  else good.sort((a, b) => Math.abs(a.distanceM - want.distanceM) - Math.abs(b.distanceM - want.distanceM))
  const out = []
  for (const r of good) if (!out.some((o) => sameRoute(r.points, o.points))) out.push(r)
  return out.map((r) => ({ route: encodePolyline(r.points), distanceM: Math.round(r.distanceM), climbM: r.climbM, busy: r.busy, quiet: r.quiet, repeats: Math.round(r.repeats * 100) / 100 }))
}

/** Reads a request without the AI. Used when the AI is down, so typing something still works. */
export function readPlainly(text) {
  const t = String(text || '').toLowerCase(), out = {}
  const d = t.match(/(\d+(?:\.\d+)?)\s*-?\s*(miles?|mi\b|kilomet\w+|km\b|k\b)/)
  if (d) out.distanceM = Number(d[1]) * (/^mi/.test(d[2]) ? 1609.344 : 1000)
  if (/out[\s-]+and[\s-]+back/.test(t)) out.shape = 'out_back'
  else if (/\bloop\b/.test(t)) out.shape = 'loop'
  if (/\b(flat|no hills|not hilly)\b/.test(t)) out.hills = 'flat'
  else if (/\b(hills?|hilly|climb)\b/.test(t)) out.hills = 'hilly'
  if (/quiet|busy|main road|traffic/.test(t)) out.quiet = true
  const dir = t.match(/\b(north|south)?\s?(east|west)?\b(?=\s|$|\.|,)/g)
  const named = (dir || []).map((x) => x.replace(/\s/g, '')).find((x) => x in BEARINGS)
  if (named) out.direction = named
  return out
}
