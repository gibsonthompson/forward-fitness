import { describe, it, expect } from 'vitest'
import { newTrack, addPoint, pause, resume, elapsedS, currentPace, averagePace, encodePolyline, routePath, finishTrack, haversine } from '../src/lib/runTracker.js'

const LAT = 33.75, M = 1 / 111195 // degrees of latitude per metre
const at = (m, t, extra) => ({ lat: LAT + m * M, lon: -84.39, t: t * 1000, acc: 8, ...extra })
const run = (track, from, to, speed, t0) => { for (let m = from, t = t0; m <= to + 1e-6; m += speed, t++) track = addPoint(track, at(m, t)); return track }

describe('run tracker', () => {
  it('measures a steady 3 km run within 1 percent, with even splits', () => {
    const t = run(newTrack(1000, 0), 0, 3003, 3, 0)
    expect(Math.abs(t.distanceM - 3003)).toBeLessThan(30)
    expect(t.splits.length).toBe(3)
    t.splits.forEach((s) => expect(Math.abs(s - 333)).toBeLessThanOrEqual(3))
    expect(averagePace(t)).toBeCloseTo(333, -1)
    expect(currentPace(t, 1001 * 1000)).toBeCloseTo(333, -1)
  })
  it('stays accurate with jittery fixes', () => {
    let t = newTrack(1609.344, 0), seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
    for (let s = 0; s <= 1200; s++) t = addPoint(t, { lat: LAT + (s * 3 + rnd() * 3) * M, lon: -84.39 + rnd() * 3 * M, t: s * 1000, acc: 6 })
    expect(Math.abs(t.distanceM - 3600) / 3600).toBeLessThan(0.05)
  })
  it('counts nothing while standing still, and no moving time at a stoplight', () => {
    let t = run(newTrack(1000, 0), 0, 300, 3, 0)
    const d = t.distanceM
    for (let s = 101; s < 221; s++) t = addPoint(t, at(300 + (s % 2) * 2, s))
    expect(t.distanceM).toBe(d)
    t = run(t, 303, 600, 3, 221)
    expect(t.movingS).toBeLessThan(205)
    expect(elapsedS(t, 320000)).toBe(320)
  })
  it('ignores poor fixes and jumps, and recovers when the jump was real', () => {
    let t = run(newTrack(1000, 0), 0, 300, 3, 0)
    const d = t.distanceM
    t = addPoint(t, at(330, 101, { acc: 80 })); t = addPoint(t, at(5000, 102)); t = addPoint(t, { lat: NaN, lon: 1, t: 1, acc: 1 })
    expect(t.distanceM).toBe(d)
    for (let s = 103; s < 110; s++) t = addPoint(t, at(9000 + s * 3, s))
    expect(t.distanceM).toBeLessThan(d + 30)
  })
  it('does not join the route across a pause', () => {
    let t = run(newTrack(1000, 0), 0, 300, 3, 0)
    const d = t.distanceM
    t = pause(t, 101000); expect(addPoint(t, at(400, 105))).toBe(t)
    t = resume(t, 161000); t = addPoint(t, at(900, 162))
    expect(t.distanceM).toBe(d)
    expect(elapsedS(t, 171000)).toBe(111)
    expect(routePath(t.points, 300, 200).d.match(/M/g).length).toBe(2)
  })
  it('bridges a locked phone and says how long it was', () => {
    let t = run(newTrack(1000, 0), 0, 300, 3, 0)
    t = addPoint(t, at(600, 200))
    expect(t.gapS).toBeGreaterThan(90)
    expect(Math.abs(t.distanceM - 600)).toBeLessThan(8)
  })
  it('encodes routes the standard way', () => {
    expect(encodePolyline([{ lat: 38.5, lon: -120.2 }, { lat: 40.7, lon: -120.95 }, { lat: 43.252, lon: -126.453 }])).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@')
    expect(haversine({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111195, -2)
    expect(finishTrack(newTrack(1000, 0), 5000)).toMatchObject({ distanceM: 0, durationS: 0, route: null })
    expect(routePath([], 10, 10).d).toBe('')
  })
})
