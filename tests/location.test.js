import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ native: true, listeners: {}, points: [], calls: [], delay: 0 }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => h.native, isPluginAvailable: () => h.native },
  registerPlugin: () => ({
    addListener: async (n, fn) => { h.listeners[n] = fn; return { remove: async () => { delete h.listeners[n] } } },
    start: async (o) => { h.calls.push(['start', o]); return { continued: !!h.continued } },
    pull: async ({ after }) => { h.calls.push(['pull', after]); const out = h.points.filter((p) => p[0] > after); await new Promise((r) => setTimeout(r, h.delay)); return { points: out } },
    setRecording: async (o) => { h.calls.push(['rec', o.on]) },
    stop: async () => { h.calls.push(['stop']) }, clear: async () => { h.calls.push(['clear']) },
  }),
}))
globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }
const { startLocation, forgetPoints } = await import('../src/services/location.js')
const { newTrack, addPoint, pause, resume } = await import('../src/lib/runTracker.js')

const M = 1 / 111195
const row = (s, m) => [s * 1000, 33.7 + m * M, -84.4, 5]
beforeEach(() => { h.points = []; h.calls = []; h.listeners = {}; h.delay = 0; h.continued = false })

describe('native recorder', () => {
  it('hands over everything recorded while locked, once and in order', async () => {
    const got = []
    const g = startLocation({ after: null, onPoints: (l) => got.push(...l), onError() {} })
    await g.ready
    h.points = Array.from({ length: 1800 }, (_, s) => row(s + 1, s * 3)) // 30 minutes with no page awake
    h.delay = 5
    h.listeners.points(); h.points.push(row(1801, 5400)); h.listeners.points(); h.listeners.points()
    await g.flush()
    expect(got.map((p) => p.t)).toEqual(h.points.map((p) => p[0]))
    let t = newTrack(1000, 0)
    t = got.reduce(addPoint, t)
    expect(t.distanceM).toBeGreaterThan(5390); expect(t.distanceM).toBeLessThan(5410)
    expect(t.gapS).toBe(0); expect(t.splits).toHaveLength(5)
  })
  it('asks only for newer points when a run reopens', async () => {
    h.points = [row(1, 0), row(2, 3), row(3, 6)]; h.continued = true
    const got = []
    expect(await startLocation({ after: 2000, onPoints: (l) => got.push(...l), onError() {} }).ready).toEqual({ continued: true })
    expect(h.calls[0]).toEqual(['start', { after: 2000 }]); expect(got.map((p) => p.t)).toEqual([3000])
  })
  it('explains problems, and goes quiet after stop', async () => {
    const onError = vi.fn(), onPoints = vi.fn()
    const g = startLocation({ onPoints, onError }); await g.ready
    h.listeners.problem({ kind: 'imprecise' }); expect(onError.mock.calls[0][0].message).toMatch(/Precise Location/)
    const p = h.listeners.points; h.points = [row(1, 0)]; g.stop(); p(); await new Promise((r) => setTimeout(r, 5))
    expect(onPoints).not.toHaveBeenCalled(); forgetPoints(); expect(h.calls.at(-1)).toEqual(['clear'])
  })
})

describe('points that arrive late', () => {
  const add = (t, from, to) => { for (let s = from; s <= to; s++) t = addPoint(t, { t: s * 1000, lat: 33.7 + s * 3 * M, lon: -84.4, acc: 5 }); return t }
  it('count when they are from before the pause, not during it', () => {
    let t = add(newTrack(1000, 0), 0, 100)
    t = pause(t, 200000)
    expect(add(t, 101, 260).distanceM).toBeCloseTo(597, -1)
    t = resume(add(t, 101, 199), 300000)
    const before = t.distanceM
    expect(add(t, 200, 299).distanceM).toBe(before)
    expect(add(t, 300, 310).distanceM - before).toBeCloseTo(30, 0)
  })
  it('ignore anything from before Start', () => { expect(add(newTrack(1000, 50000), 0, 49).points).toHaveLength(0) })
})
