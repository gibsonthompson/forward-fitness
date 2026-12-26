import { describe, it, expect } from 'vitest'
import { activeKcal, liftForHealth, runForHealth, alreadyLogged, newRuns, needsReview, fromHealth } from '../src/lib/health'
import { dayStr } from '../src/lib/dates'
import { newTrack, addPoint, pause, resume, finishTrack } from '../src/lib/runTracker'

const at = (h, m = 0) => new Date(2026, 11, 20, h, m).getTime()
const day = '2026-12-20'
const h = (o) => Object.assign({ id: 'A', start: at(7), end: at(7, 30), duration: 1800, distance: 5000, source: 'Apple Watch', watch: true }, o)
// 3 m/s north, one point every 2 s
const path = (start, seconds, from = 40) => Array.from({ length: seconds / 2 + 1 }, (_, i) => ({ lat: from + (i * 6) / 111195, lon: -75, t: start + i * 2000, acc: 5, alt: 10, altAcc: 4 }))

describe('calories', () => {
  it('is never made up without a body weight', () => { expect(activeKcal({ kind: 'run', weightLb: null, distanceM: 5000 })).toBe(null) })
  it('is in a sensible range', () => {
    expect(activeKcal({ kind: 'run', weightLb: 180, distanceM: 5000 })).toBe(388)
    expect(activeKcal({ kind: 'lift', weightLb: 180, minutes: 60 })).toBe(204)
  })
})

describe('lifting workouts sent to Health', () => {
  const w = { id: 'w', name: 'Push', date: day, startedAt: at(17), now: at(18), weightLb: 180 }
  it('uses the real start and end', () => { expect(liftForHealth(w)).toMatchObject({ kind: 'lift', start: at(17), end: at(18), name: 'Push' }) })
  it('leaves out a workout logged for another day, left open, or with no start', () => {
    expect(liftForHealth({ ...w, date: '2026-12-18' })).toBe(null)
    expect(liftForHealth({ ...w, now: at(23, 30) })).toBe(null)
    expect(liftForHealth({ ...w, startedAt: null })).toBe(null)
  })
})

describe('recorded runs sent to Health', () => {
  let t = newTrack(1609.344, at(7))
  for (const p of path(at(7), 300)) t = addPoint(t, p)
  t = resume(pause(t, at(7, 5) + 1000), at(7, 8))
  for (const p of path(at(7, 8), 300, 40.01)) t = addPoint(t, p)
  const f = finishTrack(t, at(7, 13))
  const out = runForHealth({ id: 'r', points: f.points, startedAt: f.startedAt, endedAt: f.endedAt, distanceM: f.distanceM, weightLb: null })
  it('distance pieces add up to the run and stay inside it', () => {
    expect(out.pieces.reduce((s, p) => s + p[2], 0)).toBeCloseTo(f.distanceM, -1)
    expect(out.pieces.every(([a, b]) => b > a && a >= out.start && b <= out.end)).toBe(true)
  })
  it('keeps the pause, and no distance falls inside it', () => {
    expect(out.pauses).toHaveLength(1)
    const [a, b] = out.pauses[0]
    expect(out.pieces.every((p) => p[1] <= a || p[0] >= b)).toBe(true)
  })
  it('follows a corrected distance', () => {
    const c = runForHealth({ id: 'r', points: f.points, startedAt: f.startedAt, endedAt: f.endedAt, distanceM: 2000 })
    expect(c.pieces.reduce((s, p) => s + p[2], 0)).toBeCloseTo(2000, 0)
  })
})

describe('runs from Health', () => {
  it('skips a run this phone recorded at the same time', () => {
    const mine = { started_at: new Date(at(7, 1)).toISOString(), duration_s: 1700, distance_m: 4300, date: day }
    expect(newRuns([h()], [mine], [])).toEqual([])
  })
  it('keeps a second run on the same day', () => {
    const mine = { started_at: new Date(at(17)).toISOString(), duration_s: 1800, distance_m: 5000, date: day }
    expect(newRuns([h()], [mine], [])).toHaveLength(1)
  })
  it('matches a run typed in by hand by day and distance', () => {
    expect(alreadyLogged(h(), [{ date: day, distance_m: 5100 }])).toBe(true)
    expect(alreadyLogged(h(), [{ date: day, distance_m: 9000 }])).toBe(false)
  })
  it('counts one run from two apps once, and the watch wins', () => {
    expect(newRuns([h({ id: 'S', watch: false, start: at(7, 1) }), h()], [], []).map((r) => r.id)).toEqual(['A'])
  })
  it('leaves out every copy of a skipped run', () => { expect(newRuns([h(), h({ id: 'S', watch: false })], [], ['A'])).toEqual([]) })
  it('leaves out skipped, tiny and impossible ones', () => {
    expect(newRuns([h()], [], ['A'])).toEqual([])
    expect(newRuns([h({ distance: 50 }), h({ distance: undefined }), h({ duration: 300 })], [], [])).toEqual([])
  })
  it('asks how it felt only for recent runs inside a plan', () => {
    expect(needsReview(h(), { planStart: '2026-12-01', today: '2026-12-21' })).toBe(true)
    expect(needsReview(h(), { planStart: '2026-12-01', today: '2026-12-30' })).toBe(false)
    expect(needsReview(h(), { planStart: '2026-12-21', today: '2026-12-21' })).toBe(false)
    expect(needsReview(h(), { planStart: null, today: '2026-12-21' })).toBe(false)
  })
  it('keeps the watch distance and builds splits from the route', () => {
    const r = fromHealth(h({ distance: 5380, hr: 151.6 }), path(at(7), 1800), 1000)
    expect(r).toMatchObject({ distanceM: 5380, durationS: 1800, avgHr: 152, source: 'healthkit', healthId: 'A', date: dayStr(new Date(at(7))) })
    expect(r.splits.seconds).toHaveLength(5)
    expect(r.route.length).toBeGreaterThan(20)
  })
  it('works with no route, and drops splits when the route misses part of the run', () => {
    expect(fromHealth(h(), [], 1000)).toMatchObject({ route: null, splits: null, climbM: null })
    expect(fromHealth(h({ distance: 9000 }), path(at(7), 1800), 1000).splits).toBe(null)
  })
})
