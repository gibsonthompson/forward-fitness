import { describe, it, expect, vi, afterEach } from 'vitest'
import { turns, readRoute, repeated, trimDeadEnds, climbed, makeRoutes, readPlainly, away } from '../server/routes.js'
import handler, { readRequest } from '../api/route.js'
import { haversine, encodePolyline } from '../src/lib/runTracker.js'
import { offRouteM, offCount, isOff, describeRoute } from '../src/lib/routeGuide.js'
import { decodePolyline } from '../src/lib/shareWidget.js'

const HOME = { lat: 39.96, lon: -75.18 }
// Straight lines between the points, longer than the crow flies like real streets.
const straight = (extra = {}) => async (pts) => {
  const points = []
  pts.forEach((p, i) => { if (!i) { points.push(p); return } const a = pts[i - 1]; for (let k = 1; k <= 40; k++) points.push({ lat: a.lat + ((p.lat - a.lat) * k) / 40, lon: a.lon + ((p.lon - a.lon) * k) / 40, alt: 10 }) })
  return { points, busy: 0, quiet: 1, ...extra }
}
const want = { distanceM: 5000, shape: 'loop', hills: 'any' }

describe('making routes', () => {
  it('turning points make a loop of about the asked size', () => {
    const t = turns(HOME, 'loop', 6000, 90)
    expect(t[0]).toEqual(t[3])
    expect(haversine(t[0], t[1]) + haversine(t[1], t[2]) + haversine(t[2], t[3])).toBeCloseTo(6000, -2)
  })
  it('resizes until the distance is within 10%, for loops and out and back', async () => {
    for (const shape of ['loop', 'out_back']) {
      const out = await makeRoutes(HOME, { ...want, shape }, straight(), 10)
      expect(out.length).toBeGreaterThan(0)
      for (const r of out) {
        expect(Math.abs(r.distanceM - 5000)).toBeLessThan(500)
        const p = decodePolyline(r.route)
        expect(haversine(p[0], p[p.length - 1])).toBeLessThan(5) // ends where it starts
      }
    }
  })
  it('never offers a route along busy roads', async () => {
    expect(await makeRoutes(HOME, want, straight({ busy: 0.5 }), 0)).toEqual([])
    expect(await makeRoutes(HOME, { ...want, quiet: true }, straight({ busy: 0.1 }), 0)).toEqual([])
  })
  it('stops after 9 requests, since each one costs', async () => {
    const draw = vi.fn(async () => null)
    expect(await makeRoutes(HOME, want, draw, 0)).toEqual([])
    expect(draw).toHaveBeenCalledTimes(9)
  })
  it('passes on an outage, but not when one direction still worked', async () => {
    await expect(makeRoutes(HOME, want, async () => { throw new Error('down') }, 0)).rejects.toThrow('down')
    let n = 0
    const some = await makeRoutes(HOME, want, async (p) => { if (n++ === 0) throw new Error('blip'); return straight()(p) }, 0)
    expect(some.length).toBeGreaterThan(0)
  })
  it('heads the way they asked', async () => {
    const [r] = await makeRoutes(HOME, { ...want, shape: 'out_back', direction: 'north' }, straight(), 180)
    expect(Math.max(...decodePolyline(r.route).map((p) => p.lat))).toBeGreaterThan(HOME.lat + 0.015)
  })
  it('sorts flat first or hilly first', async () => {
    let n = 0
    const hills = async (p) => { const k = n++, r = await straight()(p); r.points = r.points.map((q, i) => ({ ...q, alt: i % 40 < 20 ? 0 : k * 20 })); return r }
    const flat = await makeRoutes(HOME, { ...want, hills: 'flat' }, hills, 0)
    expect(flat[0].climbM).toBeLessThan(flat[flat.length - 1].climbM)
  })
  it('spots repeated streets and trims dead ends', () => {
    const a = HOME, b = away(a, 1000, 0), c = away(b, 1000, 90)
    expect(repeated([a, b, c, a])).toBeLessThan(0.1)
    expect(repeated([a, b, c, b, a])).toBeGreaterThan(0.9)
    const end = away(b, 100, 0)
    expect(trimDeadEnds([a, b, end, b, c])).toEqual([a, b, c])
  })
  it('reads the routing service: joins legs, lines heights up, adds up road types', () => {
    const r = readRoute({ features: [{ geometry: { type: 'MultiLineString', coordinates: [[[-75, 40], [-75, 40.01]], [[-75, 40.01], [-75.01, 40.01]]] }, properties: { legs: [{ elevation: [5, 25], steps: [{ distance: 300, road_class: 'primary' }] }, { elevation: [25, 5], steps: [{ distance: 700, road_class: 'residential' }] }] } }] })
    expect(r.points).toEqual([{ lat: 40, lon: -75, alt: 5 }, { lat: 40.01, lon: -75, alt: 25 }, { lat: 40.01, lon: -75.01, alt: 5 }])
    expect(r.busy).toBeCloseTo(0.3); expect(r.quiet).toBeCloseTo(0.7)
    expect(readRoute({ features: [] })).toBe(null)
    expect(climbed([0, 1, 0, 2, 0, 10, 4, 12])).toBe(18)
  })
  it('understands simple requests without the AI', () => {
    expect(readPlainly('a flat 4 mile loop, avoid busy roads')).toEqual({ distanceM: 4 * 1609.344, shape: 'loop', hills: 'flat', quiet: true })
    expect(readPlainly('10k out and back heading north east')).toMatchObject({ distanceM: 10000, shape: 'out_back', direction: 'northeast' })
    expect(readPlainly('surprise me')).toEqual({})
  })
})

describe('following a route', () => {
  const route = [HOME, away(HOME, 1000, 0)]
  it('measures how far off they are, and waits for three fixes', () => {
    expect(offRouteM(away(away(HOME, 500, 0), 80, 90), route)).toBeCloseTo(80, 0)
    const lost = { ...away(away(HOME, 500, 0), 120, 90), acc: 10 }
    let n = 0
    for (let i = 0; i < 2; i++) n = offCount(n, lost, route)
    expect(isOff(n)).toBe(false)
    n = offCount(n, lost, route); expect(isOff(n)).toBe(true)
    expect(offCount(n, HOME, route)).toBe(0)
  })
  it('describes only what the data shows', () => {
    expect(describeRoute({ climbM: 30, quiet: 0.9, busy: 0, repeats: 0 }, 'mi')).toBe('98 ft climb · Mostly quiet streets')
    expect(describeRoute({ climbM: null, quiet: null, busy: null, repeats: 0 }, 'km')).toBe('')
  })
})

describe('/api/route', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })
  const res = () => { const o = { code: 0, body: null, setHeader() {}, status(c) { o.code = c; return o }, json(b) { o.body = b; return o }, end() {} }; return o }
  const post = (body) => ({ method: 'POST', headers: { authorization: 'Bearer t' }, body })
  function setup(geo) {
    vi.stubEnv('GEOAPIFY_API_KEY', 'secret-key'); vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co'); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'a')
    const seen = { geo: [], finish: null }
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      url = String(url)
      if (url.includes('iron_ai_begin')) { seen.begin = JSON.parse(init.body); return Response.json({ ok: true, id: 'r', finish_key: 'k' }) }
      if (url.includes('iron_ai_finish')) { seen.finish = JSON.parse(init.body); return Response.json(true) }
      seen.geo.push(url); return geo(url)
    }))
    return seen
  }
  const draws = async (url) => {
    const pts = new URL(url).searchParams.get('waypoints').split('|').map((p) => { const [lat, lon] = p.split(',').map(Number); return { lat, lon } })
    const { points } = await straight()(pts)
    return Response.json({ features: [{ geometry: { type: 'LineString', coordinates: points.map((p) => [p.lon, p.lat]) }, properties: { legs: [] } }] })
  }
  it('is hidden until the key is set', async () => {
    vi.stubEnv('GEOAPIFY_API_KEY', '')
    const a = res(); await handler({ method: 'GET', headers: {} }, a); expect(a.body).toEqual({ ready: false })
    const b = res(); await handler(post({}), b); expect(b.code).toBe(503)
    const c = res(); await handler({ method: 'POST', headers: {} }, c); expect(c.code).toBe(401)
  })
  it('returns checked routes and counts the request', async () => {
    const seen = setup(draws), r = res()
    await handler(post({ start: HOME, distanceM: 5000, shape: 'loop' }), r)
    expect(r.code).toBe(200); expect(r.body.routes.length).toBeGreaterThan(0)
    expect(seen.begin.p_feature).toBe('route'); expect(seen.finish.p_status).toBe('done')
  })
  it('refuses bad starts and distances before spending on routes', async () => {
    const seen = setup(draws)
    let r = res(); await handler(post({ start: { lat: '1', lon: 2 }, distanceM: 5000 }), r); expect(r.code).toBe(400)
    r = res(); await handler(post({ start: HOME, distanceM: 90000 }), r); expect(r.code).toBe(400)
    expect(seen.geo).toEqual([]); expect(seen.finish.p_status).toBe('failed')
  })
  it('never logs the key or the start point when the service is down', async () => {
    setup(() => new Response('', { status: 500 }))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {}), r = res()
    await handler(post({ start: HOME, distanceM: 5000 }), r)
    expect(r.code).toBe(502)
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret-key|39\.96/)
  })
  it('the AI only returns settings', async () => {
    const create = vi.fn(async () => ({ model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify({ distance: 4, unit: 'mi', shape: 'loop', hills: 'flat', quiet: null, direction: null }) }] }))
    expect(await readRequest('flat 4 miler', { messages: { create } })).toEqual({ distanceM: 4 * 1609.344, shape: 'loop', hills: 'flat' })
    expect(JSON.stringify(create.mock.calls[0][0])).not.toContain('39.96')
  })
})
