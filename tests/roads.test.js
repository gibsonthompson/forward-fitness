import { describe, it, expect } from 'vitest'
import { roadIndex, roadMatcher, streetAt } from '../src/lib/roads.js'
import { tilesFor } from '../src/services/roads.js'

const AT = { lat: 34, lon: -84 }
const ix0 = roadIndex(AT)
const ll = (x, y) => { const p = ix0.lonLat(x, y); return [p.lon, p.lat] }
const pt = (x, y, extra) => Object.assign(ix0.lonLat(x, y), extra)
// Oak runs east, Elm runs north from its end, Pine is the next street over from Oak.
const road = (name, ...pts) => ({ line: pts.map((p) => ll(...p)), nm: name })
const town = [road('Oak Lane', [0, 0], [200, 0]), road('Elm Drive', [200, 0], [200, 300]), road('Pine Court', [0, 45], [180, 45])]
const make = (roads = town) => { const ix = roadIndex(AT); ix.addRoads(roads.map(({ line }) => ({ line }))); ix.addNames(roads.map(({ line, nm }) => ({ line, name: nm }))); return ix }
const xy = (list) => list.map((p) => ix0.xy(p.lon, p.lat))
const run = (m, from, to, wobble = () => 0, extra) => { const n = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 4); const len = Math.hypot(to[0] - from[0], to[1] - from[1]); for (let i = 0; i <= n; i++) { const w = wobble(i), ux = (to[0] - from[0]) / len, uy = (to[1] - from[1]) / len; m.add(pt(from[0] + (to[0] - from[0]) * i / n - uy * w, from[1] + (to[1] - from[1]) * i / n + ux * w, i ? undefined : extra)) } }

describe('finding the street', () => {
  it('draws a wobbly run down the middle of the road', () => {
    const m = roadMatcher(make()); run(m, [10, 0], [190, 0], (i) => 6 * Math.sin(i / 3))
    for (const [, y] of xy(m.line())) expect(Math.abs(y)).toBeLessThan(0.5)
    expect(m.here().street).toBe('Oak Lane')
  })
  it('follows the corner onto the next street', () => {
    const m = roadMatcher(make()); run(m, [100, 3], [200, 3]); run(m, [203, 6], [203, 120])
    const line = xy(m.line())
    expect(line.some(([x, y]) => Math.hypot(x - 200, y) < 1)).toBe(true)
    expect(m.here().street).toBe('Elm Drive')
  })
  it('one stray fix does not jump to the next street', () => {
    const m = roadMatcher(make()); run(m, [10, 0], [90, 0]); m.add(pt(98, 15)); run(m, [106, 0], [180, 0])
    for (const [, y] of xy(m.line())) expect(Math.abs(y)).toBeLessThan(1)
  })
  it('leaves a run across open ground exactly where it was measured', () => {
    const m = roadMatcher(make()); run(m, [-300, -200], [-100, -200])
    const line = xy(m.line()); expect(m.here().street).toBe(null)
    for (const [, y] of line) expect(y).toBeCloseTo(-200, 1)
    expect(line[line.length - 1][0]).toBeCloseTo(-100, 0)
  })
  it('crossing a road is not running on it', () => {
    const m = roadMatcher(make([town[0]])); run(m, [100, -80], [100, 80])
    for (const [x] of xy(m.line())) expect(x).toBeCloseTo(100, 0)
  })
  it('keeps the break at a pause', () => {
    const m = roadMatcher(make()); run(m, [10, 0], [60, 0]); run(m, [120, 0], [180, 0], undefined, { brk: 1 })
    expect(m.line().filter((p) => p.brk)).toHaveLength(1)
  })
  it('a sidewalk takes the name of the street beside it', () => {
    const ix = make([town[0]]); ix.addRoads([{ line: [ll(0, 9), ll(200, 9)] }])
    const m = roadMatcher(ix); run(m, [10, 9], [150, 9])
    expect(m.here().street).toBe('Oak Lane'); expect(xy([m.here()])[0][1]).toBeCloseTo(9, 0)
  })
  it('no roads at all gives the measured line back', () => {
    const m = roadMatcher(roadIndex(AT)); run(m, [0, 0], [80, 0])
    expect(xy(m.line()).pop()[0]).toBeCloseTo(80, 0)
    expect(roadMatcher(roadIndex(AT)).here()).toBe(null); expect(roadMatcher(roadIndex(AT)).line()).toEqual([])
  })
  it('names the street before the start only when it is clear', () => {
    expect(streetAt(make(), pt(90, 5))).toBe('Oak Lane')
    expect(streetAt(make(), pt(90, 22))).toBe(null)
    expect(streetAt(make(), pt(198, 3))).toBe(null)
  })
  it('asks for the next square near an edge', () => {
    expect(tilesFor([{ lat: 34, lon: -84 }]).length).toBeGreaterThanOrEqual(1)
    expect(tilesFor([{ lat: 34.005, lon: -83.99 + 0.0001 }]).every((k) => /^\d+\/\d+$/.test(k))).toBe(true)
  })
})
