import { expect, it } from 'vitest'
import { encodePolyline, haversine } from '../src/lib/runTracker.js'
import { decodePolyline, safeRoute, looksFor, firstLook, HIDE_M } from '../src/lib/shareWidget.js'

const M = 1 / 111195
const straight = (m) => Array.from({ length: m / 10 + 1 }, (_, i) => ({ lat: 40 + i * 10 * M, lon: -75 }))
it('reads back a saved route', () => {
  const p = [{ lat: 40.12345, lon: -75.5 }, { lat: -3.2, lon: 170.00001 }]
  expect(decodePolyline(encodePolyline(p))).toEqual(p)
})
it('never shows the start or finish of a route', () => {
  const run = straight(3000), out = safeRoute(run)
  for (const p of out) { expect(haversine(p, run[0])).toBeGreaterThan(HIDE_M); expect(haversine(p, run.at(-1))).toBeGreaterThan(HIDE_M) }
  expect(out.length).toBeGreaterThan(200)
})
it('hides home when a run passes it again halfway, without joining the gap', () => {
  const out1 = straight(1500), loop = out1.concat(out1.slice().reverse(), out1)
  const out = safeRoute(loop)
  expect(out.every((p) => haversine(p, loop[0]) > HIDE_M)).toBe(true)
  expect(out.filter((p) => p.brk).length).toBeGreaterThanOrEqual(2)
})
it('has no route for short runs', () => {
  expect(safeRoute(straight(700))).toBe(null)
  expect(safeRoute([])).toBe(null)
})
it('only offers looks that have something to show', () => {
  const d = { stats: [{ v: '18', l: 'Sets' }], lines: [], record: null, route: null }
  expect(looksFor(d).map((l) => l.id)).toEqual(['stats', 'light', 'bold', 'line'])
  expect(firstLook(d)).toBe('stats')
  expect(firstLook({ ...d, route: [{}] })).toBe('route')
  expect(firstLook({ ...d, lines: [{}], record: {} })).toBe('record')
})
