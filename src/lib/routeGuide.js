// Following a planned route, and the words that describe one. Pure functions.
const K = 111195

/** Metres from a spot to the nearest part of a route. */
export function offRouteM(here, route) {
  if (!here || !route || route.length < 2) return 0
  const c = Math.cos((here.lat * Math.PI) / 180)
  let best = Infinity, px = (route[0].lon - here.lon) * K * c, py = (route[0].lat - here.lat) * K
  for (let i = 1; i < route.length; i++) {
    const x = (route[i].lon - here.lon) * K * c, y = (route[i].lat - here.lat) * K
    const dx = x - px, dy = y - py, len = dx * dx + dy * dy
    const t = len ? Math.max(0, Math.min(1, -(px * dx + py * dy) / len)) : 0
    best = Math.min(best, Math.hypot(px + t * dx, py + t * dy))
    px = x; py = y
  }
  return best
}

const LIMIT_M = 45
/** Off route only after 3 fixes in a row, so one bad fix doesn't cry wolf. Returns the next count. */
export function offCount(count, here, route) {
  return offRouteM(here, route) > LIMIT_M + Math.min(30, (here && here.acc) || 0) ? count + 1 : 0
}
export const isOff = (count) => count >= 3

/** What to say about a route, from what the map data shows. */
export function describeRoute(r, units) {
  const out = []
  if (r.climbM != null) out.push(units === 'mi' ? Math.round(r.climbM * 3.28084) + ' ft climb' : r.climbM + ' m climb')
  if (r.repeats > 0.3) out.push('Repeats some streets')
  else if (r.quiet != null && r.quiet >= 0.75) out.push('Mostly quiet streets')
  else if (r.busy != null && r.busy > 0.08) out.push('Some busy roads')
  return out.join(' · ')
}
