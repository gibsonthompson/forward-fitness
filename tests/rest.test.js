import { describe, it, expect, vi, afterEach } from 'vitest'
import { restSecondsFrom, newRest, restLeft, adjustedRest, saveRest, loadRest } from '../src/lib/rest.js'

const T = 1_800_000_000_000
afterEach(() => vi.unstubAllGlobals())

describe('rest timer', () => {
  it('keeps Off as Off', () => {
    expect(restSecondsFrom(0)).toBe(0)
    expect(restSecondsFrom('0')).toBe(0)
    expect(restSecondsFrom(90)).toBe(90)
    for (const bad of [undefined, null, '', 'abc', -5]) expect(restSecondsFrom(bad)).toBe(120)
    expect(newRest(0, T)).toBe(null)
  })
  it('works from the clock, so time away still counts', () => {
    const r = newRest(90, T)
    expect(restLeft(r, T)).toBe(90)
    expect(restLeft(r, T + 60_000)).toBe(30)
    expect(restLeft(r, T + 89_500)).toBe(1)
    expect(restLeft(r, T + 600_000)).toBe(0)
    expect(restLeft(r, T - 200)).toBe(90) // a clock read just before the start never shows 91
  })
  it('adds and removes time', () => {
    const r = newRest(90, T)
    expect(restLeft(adjustedRest(r, 15, T + 10_000), T + 10_000)).toBe(95)
    expect(adjustedRest(r, 15, T).total).toBe(105)
    expect(restLeft(adjustedRest(r, -15, T), T)).toBe(75)
    expect(adjustedRest(r, -15, T + 80_000)).toBe(null)
    expect(adjustedRest(null, 15, T)).toBe(null)
  })
  it('survives a reload, for the same person, until it ends', () => {
    const store = {}
    vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v }, removeItem: (k) => { delete store[k] } })
    const r = newRest(90, T)
    saveRest(r, 'me')
    expect(loadRest('me', T + 30_000)).toEqual(r)
    expect(loadRest('someone-else', T + 30_000)).toBe(null)
    expect(loadRest('me', T + 90_000)).toBe(null)
    saveRest(null, 'me')
    expect(loadRest('me', T)).toBe(null)
    store['ff-rest'] = '{broken'
    expect(loadRest('me', T)).toBe(null)
  })
})
