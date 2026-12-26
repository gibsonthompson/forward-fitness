import { describe, it, expect } from 'vitest'
import { newTrack, addPoint, climbM, runProfile, splitSpeech, finishTrack } from '../src/lib/runTracker.js'
import { splitRows } from '../src/screens/RunDetail.jsx'

const M = 1 / 111195
let seed = 11
const noise = (n) => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * n }
const run = (n, alt, unit = 1000, speed = () => 3) => { let t = newTrack(unit, 0), m = 0; for (let s = 0; s <= n; s++) { t = addPoint(t, { t: s * 1000, lat: 33.7 + m * M, lon: -84.4, acc: 5, alt: alt(m), altAcc: 4 }); m += speed(s) } return t }

describe('climb', () => {
  it('is zero on a flat noisy run', () => { expect(climbM(run(1200, () => 300 + noise(1.5)).points)).toBe(0) })
  it('adds up two hills through the noise', () => {
    const t = run(1300, (m) => 300 + 20 * (1 - Math.cos((m / 1950) * 2 * Math.PI)) / 1 + noise(1)) // up and down 40 m, twice
    expect(climbM(t.points)).toBeGreaterThan(72); expect(climbM(t.points)).toBeLessThan(86)
  })
  it('is unknown without altitude, not zero', () => {
    const t = run(400, () => null)
    expect(climbM(t.points)).toBe(null); expect(finishTrack(t, 400000).splits.profile.alt).toBe(null)
  })
  it('ignores altitude the phone is unsure of', () => { expect(addPoint(newTrack(1000, 0), { t: 1, lat: 1, lon: 1, acc: 5, alt: 90, altAcc: 60 }).points[0].alt).toBeUndefined() })
})
describe('charts', () => {
  it('show where the pace changed', () => {
    const p = runProfile(run(1000, () => 100, 1000, (s) => (s < 500 ? 2.5 : 4)).points)
    expect(p.pace[2]).toBeCloseTo(400, -1); expect(p.pace.at(-2)).toBeCloseTo(250, -1)
    expect(p.d.length).toBeLessThanOrEqual(60); expect(p.alt.every((x) => x === 100)).toBe(true)
  })
  it('are skipped for a very short run', () => { expect(runProfile(run(50, () => 1).points)).toBe(null); expect(runProfile([])).toBe(null) })
})
describe('voice', () => {
  it('reads the first split and later ones', () => {
    expect(splitSpeech({ unitM: 1609.344, splits: [492] })).toBe('1 mile. Time, 8 minutes 12 seconds.')
    expect(splitSpeech({ unitM: 1000, splits: [300, 301, 3000] })).toBe('3 kilometers. Time, 1 hour 1 second. Last kilometer, 50 minutes. Average, 20 minutes.')
  })
})
describe('splits table', () => {
  it('includes the last part mile, and nothing for a run logged by hand', () => {
    const r = splitRows({ distance_m: 2500, duration_s: 760, splits: { unit_m: 1000, seconds: [300, 310] } })
    expect(r.map((x) => x.label)).toEqual(['1', '2', '0.50']); expect(r[2].paceS).toBeCloseTo(300)
    expect(splitRows({ distance_m: 2500, duration_s: 760, splits: null })).toEqual([])
    expect(splitRows({ distance_m: 2010, duration_s: 613, splits: { unit_m: 1000, seconds: [300, 310] } })).toHaveLength(2)
  })
})
