// Works out which street, path or trail a runner is on, and draws the run along it. Pure functions:
// src/services/roads.js supplies the streets. It only changes what's drawn. Distance, pace and the
// saved route always come from the measured points.
//
// For every ~8 m of running it scores each road nearby, plus "not on a road", by how far away it is,
// whether it points the way they're running, and whether they could have got there from the last spot.
// The best chain wins (the Viterbi algorithm), so one stray fix can't jump the line to the next street.

const K = 111195 // metres per degree
const REACH_M = 28 // further than this is never the road they're on
const STEP_M = 8
const SPREAD_M = 7 // normal distance from the middle of the road: GPS error plus running at the side
const OFF_ROAD = 2.6 // the score of "not on a road", the same as being about 16 m from one
const LEAVE = 4 // changing between a road and open ground
const TURN = 1.2 // changing from one road to another
const CELL = 60

/**
 * roads: [{ line: [[lon, lat], ...], name?, minor? }]. minor: car parks and alleys, chosen only when clearly right.
 * at: any spot nearby, which becomes the middle of a flat map in metres.
 */
export function roadIndex(at) {
  const c = Math.cos((at.lat * Math.PI) / 180) * K
  const cells = new Map(), names = new Map()
  const xy = (lon, lat) => [(lon - at.lon) * c, (lat - at.lat) * K]
  function add(into, road) {
    const pts = road.line.map(([lon, lat]) => xy(lon, lat))
    const r = { pts, name: road.name || null, minor: !!road.minor }
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i]
      for (let x = Math.floor(Math.min(ax, bx) / CELL); x <= Math.floor(Math.max(ax, bx) / CELL); x++) {
        for (let y = Math.floor(Math.min(ay, by) / CELL); y <= Math.floor(Math.max(ay, by) / CELL); y++) {
          const key = x + ',' + y
          if (!into.has(key)) into.set(key, [])
          into.get(key).push([r, i])
        }
      }
    }
  }
  /** The nearest spot on each road within reach, closest first. */
  function near(from, x, y, reach) {
    const best = new Map(), cx = Math.floor(x / CELL), cy = Math.floor(y / CELL)
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) {
      for (const [road, k] of from.get(i + ',' + j) || []) {
        const [ax, ay] = road.pts[k - 1], [bx, by] = road.pts[k]
        const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy
        if (!len) continue
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len))
        const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px - x, py - y)
        const had = best.get(road)
        if (d <= reach && (!had || d < had.d)) best.set(road, { road, k, x: px, y: py, d, ux: dx / Math.sqrt(len), uy: dy / Math.sqrt(len) })
      }
    }
    return Array.from(best.values()).sort((a, b) => a.d - b.d)
  }
  /** The name of the road at a spot. Names come as their own lines, drawn along the same streets. A sidewalk has none, so it takes the street beside it. */
  function nameAt(hit) {
    if (hit.road.name) return hit.road.name
    const n = near(names, hit.x, hit.y, 18).find((h) => Math.abs(h.ux * hit.ux + h.uy * hit.uy) > 0.85)
    return n ? n.road.name : null
  }
  return {
    xy, nameAt,
    lonLat: (x, y) => ({ lon: at.lon + x / c, lat: at.lat + y / K }),
    addRoads: (list) => list.forEach((r) => add(cells, r)),
    addNames: (list) => list.forEach((r) => add(names, r)),
    near: (x, y) => near(cells, x, y, REACH_M),
  }
}

/** Follows one run. add() each new point once, in order, then read line() and here(). */
export function roadMatcher(index) {
  const steps = [] // { x, y, i, brk, spots: [{ hit, cost, from }] }
  const pts = [] // everything added: { x, y, brk }
  let since = null // the last point that became a step

  function add(p) {
    const [x, y] = index.xy(p.lon, p.lat)
    pts.push({ x, y, brk: !!p.brk })
    if (since && !p.brk && Math.hypot(x - since.x, y - since.y) < STEP_M) return
    const brk = !since || !!p.brk
    const dx = brk ? 0 : x - since.x, dy = brk ? 0 : y - since.y, moved = Math.hypot(dx, dy)
    const spots = index.near(x, y).slice(0, 8).map((hit) => {
      const along = moved ? (hit.ux * dx + hit.uy * dy) / moved : 1
      return { hit, own: hit.d * hit.d / (2 * SPREAD_M * SPREAD_M) + 3 * (1 - along * along) + (hit.road.minor ? 0.6 : 0) }
    })
    spots.push({ hit: null, own: OFF_ROAD })
    const before = steps.length ? steps[steps.length - 1].spots : null
    for (const s of spots) {
      s.cost = Infinity; s.from = 0
      if (!before) s.cost = 0
      else before.forEach((b, i) => {
        let c = b.cost
        if (!brk) {
          if (!b.hit !== !s.hit) c += LEAVE
          else if (s.hit) c += apart(Math.hypot(s.hit.x - b.hit.x, s.hit.y - b.hit.y) - moved) + (b.hit.road === s.hit.road ? 0 : TURN + gap(b.hit, s.hit) / 4)
        }
        if (c < s.cost) { s.cost = c; s.from = i }
      })
      s.cost += s.own
    }
    steps.push({ x, y, i: pts.length - 1, brk, spots })
    since = { x, y }
  }

  const cheapest = (step) => step.spots.reduce((a, s, i, all) => (s.cost < all[a].cost ? i : a), 0)
  function chain() {
    const out = []
    if (!steps.length) return out
    let k = cheapest(steps[steps.length - 1])
    for (let i = steps.length - 1; i >= 0; i--) { const s = steps[i].spots[k]; out[i] = s.hit; k = s.from }
    return out
  }

  /** The points to draw: [{ lat, lon, brk? }]. On the road where there is one, exactly as measured where there isn't. */
  function line() {
    const hits = chain(), out = []
    const put = (x, y, brk) => { const p = index.lonLat(x, y); if (brk) p.brk = 1; out.push(p) }
    steps.forEach((s, n) => {
      const hit = hits[n], was = n && !s.brk ? hits[n - 1] : null
      if (hit && was) corners(was, hit).forEach(([x, y]) => put(x, y))
      if (!hit && n && !s.brk && !hits[n - 1]) for (let i = steps[n - 1].i + 1; i < s.i; i++) put(pts[i].x, pts[i].y)
      put(hit ? hit.x : s.x, hit ? hit.y : s.y, s.brk && n > 0)
    })
    const end = tail(hits)
    if (end) put(end.x, end.y)
    return out
  }
  /** The newest point, which may not have moved far enough to be a step yet. */
  function tail(hits, fix) {
    const p = fix || pts[pts.length - 1], on = hits[hits.length - 1]
    if (!p || (!fix && steps[steps.length - 1].i === pts.length - 1)) return null
    return on ? index.near(p.x, p.y).find((h) => h.road === on.road) || on : p
  }
  /** Where they are now: { lat, lon, street }. fix: a newer position than the last point added. Null before the first point. */
  function here(fix) {
    if (!pts.length) return null
    const [x, y] = fix ? index.xy(fix.lon, fix.lat) : []
    const hits = chain(), on = hits[hits.length - 1], t = tail(hits, fix && { x, y }) || on || pts[pts.length - 1]
    return Object.assign(index.lonLat(t.x, t.y), { street: on ? index.nameAt(on) : null })
  }
  return { add, line, here, get count() { return pts.length } }
}

/** Going further along the road than they really moved is suspicious. Going less far is usually just a wobble. */
const apart = (extra) => (extra > 0 ? extra / 4 : -extra / 10)
/** Metres from a spot on a new road to the old one, beyond one step. Near zero at a real turn, large for the next street over. */
function gap(old, now) {
  const p = old.road.pts
  let best = Infinity
  for (let i = Math.max(1, old.k - 3); i <= Math.min(p.length - 1, old.k + 3); i++) {
    const [ax, ay] = p[i - 1], dx = p[i][0] - ax, dy = p[i][1] - ay, len = dx * dx + dy * dy
    const t = len ? Math.max(0, Math.min(1, ((now.x - ax) * dx + (now.y - ay) * dy) / len)) : 0
    best = Math.min(best, Math.hypot(ax + t * dx - now.x, ay + t * dy - now.y))
  }
  return Math.max(0, best - 12)
}

/** The bends between two spots, so the line follows the road round a corner instead of cutting it. */
function corners(a, b) {
  if (a.road === b.road) {
    const p = a.road.pts, out = []
    if (Math.abs(a.k - b.k) > 12) return out
    if (a.k < b.k) for (let i = a.k; i < b.k; i++) out.push(p[i])
    else for (let i = a.k - 1; i >= b.k; i--) out.push(p[i])
    return out
  }
  const direct = Math.hypot(a.x - b.x, a.y - b.y)
  let best = null, least = direct * 1.6 + 6
  const close = (h) => h.road.pts.slice(Math.max(0, h.k - 3), h.k + 3)
  for (const p of close(a)) for (const q of close(b)) {
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.5) continue
    const way = Math.hypot(p[0] - a.x, p[1] - a.y) + Math.hypot(p[0] - b.x, p[1] - b.y)
    if (way < least) { least = way; best = p }
  }
  return best ? [best] : []
}

/** The street someone is standing on before they move. Null unless it's clearly the closest. */
export function streetAt(index, at) {
  const [x, y] = index.xy(at.lon, at.lat)
  const named = index.near(x, y).map((h) => ({ d: h.d, name: index.nameAt(h) })).filter((h) => h.name)
  if (!named.length || named[0].d > 18) return null
  const other = named.find((h) => h.name !== named[0].name)
  return other && other.d - named[0].d < 8 ? null : named[0].name
}
