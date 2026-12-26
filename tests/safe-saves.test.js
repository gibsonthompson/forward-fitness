import { describe, it, expect, vi } from 'vitest'
vi.mock('../src/supabaseClient', () => ({ supabase: {} }))
import { withEntry, withoutSent, withWaiting } from '../src/lib/workoutQueue.js'
import { profileFrom, settingsPatch, changedKeys, EMPTY_PROFILE } from '../src/lib/settings.js'
import { newId } from '../src/lib/newId.js'
import { runChanges, todayStr } from '../src/services/running.js'
import { trainingPaces, addDays } from '../src/lib/running'

const w = (id, date, at) => ({ id, date, exercises: [], at })

describe('workouts waiting to sync', () => {
  it('shows waiting workouts in place, and hides ones deleted here', () => {
    const rows = [w('a', '2026-12-01', '1'), w('b', '2026-12-03', '1')]
    let q = withEntry([], w('c', '2026-12-02', '1'))
    q = withEntry(q, { id: 'a', deleted: true })
    expect(withWaiting(rows, q).map((x) => x.id)).toEqual(['c', 'b'])
  })
  it('counts one the database already has only once, and shows the newer edit', () => {
    const out = withWaiting([w('a', '2026-12-01', '1')], withEntry([], { ...w('a', '2026-12-05', '1'), exercises: [1] }))
    expect(out).toEqual([{ id: 'a', date: '2026-12-05', at: '1', exercises: [1] }])
  })
  it('keeps two workouts on one day in the order they were done', () => {
    expect(withWaiting([w('late', '2026-12-01', '2026-12-01T20'), w('early', '2026-12-01', '2026-12-01T08')], []).map((x) => x.id)).toEqual(['early', 'late'])
  })
  it('an edit made while it was being sent still goes out', () => {
    const q = withEntry([], w('a', '2026-12-01', '1')), sent = q[0]
    const edited = withEntry(q, { ...sent, date: '2026-12-02' })
    expect(withoutSent(edited, sent)).toHaveLength(1)
    expect(withoutSent(q, sent)).toHaveLength(0)
  })
})

describe('settings', () => {
  const row = { id: 'p', weight: 150, settings: { restSeconds: 0, weekSchedule: ['a'], goals: ['strength'], mystery: 1 } }
  it('sends only what changed', () => {
    const p = profileFrom(row)
    expect(p.restSeconds).toBe(0)
    expect(settingsPatch(p, { ...p, weekSchedule: ['b'] })).toEqual({ weekSchedule: ['b'] })
    expect(settingsPatch(p, p)).toEqual({})
    expect(changedKeys(p, { ...p, weight: 160 })).toEqual({ weight: 160 })
  })
  it('sends everything for a new account', () => {
    const patch = settingsPatch(profileFrom(null), { ...EMPTY_PROFILE, level: 'new' })
    expect(patch).toMatchObject({ level: 'new', weight: 180, activeSplits: [] })
  })
})

it('makes real ids', () => { expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); expect(newId()).not.toBe(newId()) })

describe('one run, one save', () => {
  const day = todayStr()
  const setup = { units: 'mi', days: 4, level: 'intermediate', weeklyM: 25000, planStart: addDays(day, -14), longDay: 6, runDays: [1, 3, 5, 6] }
  const state = (over) => ({
    goal: { id: 'g', distance_m: 5000, target_time_s: 1300, goal_date: addDays(day, 60), setup },
    plan: { id: 'p', version: 3, current_vdot: 40, paces: trainingPaces(40), phases: {} },
    sessions: [
      { id: 's1', date: day, type: 'easy', status: 'planned', distance_m: 5000, structure: {} },
      { id: 's2', date: addDays(day, 2), type: 'interval', status: 'planned', distance_m: 7000, structure: { work: { pace: 'interval' } }, target_pace: trainingPaces(40).interval },
    ], runs: [], estimates: [], changes: [], ...over,
  })
  const run = { date: day, distanceM: 5000, durationS: 2000, rpe: 3, pain: 'none', notes: '' }
  it('puts everything in one change and names the plan it was based on', () => {
    const { change, result } = runChanges(state(), run, 's1', 'r1')
    expect(change.run).toMatchObject({ id: 'r1', plan_session_id: 's1', distance_m: 5000 })
    expect(change.expect).toEqual({ plan_id: 'p', version: 3 })
    expect(change.session_updates[0]).toEqual({ id: 's1', status: 'done' })
    expect(result.run.id).toBe('r1')
  })
  it('works with no goal', () => {
    const { change } = runChanges(state({ goal: null, plan: null, sessions: [] }), run, null, 'r1')
    expect(change).toEqual({ run: expect.objectContaining({ id: 'r1' }) })
  })
  it('pain brings rest days, saved with the run', () => {
    const { change, result } = runChanges(state(), { ...run, pain: 'affected', rpe: 8 }, 's1', 'r1')
    expect(result.adjustments).toHaveLength(1)
    expect(change.session_updates).toContainEqual({ id: 's2', status: 'skipped' })
    expect(change.changes.length).toBeGreaterThan(0)
  })
  it('a hard run swapped for an easy one gets the easy pace', () => {
    const s = state(); s.sessions[1].date = addDays(day, 5)
    const { change } = runChanges(s, { ...run, pain: 'affected', rpe: 8 }, 's1', 'r1')
    expect(change.session_updates.find((u) => u.id === 's2')).toMatchObject({ type: 'easy', target_pace: trainingPaces(40).easy })
  })
  it('a race rebuilds the plan from tomorrow, not on top of today', () => {
    const { change, result } = runChanges(state(), { ...run, durationS: 1300, rpe: 10, isRace: true }, 's1', 'r1')
    expect(result.newVdot).toBeGreaterThan(40)
    expect(change.clear).toEqual({ plan_id: 'p', from: addDays(day, 1) })
    expect(change.sessions.length).toBeGreaterThan(10)
    expect(change.sessions.every((s) => s.date > day && s.plan_id === 'p')).toBe(true)
    expect(change.plan_update.current_vdot).toBe(result.newVdot)
  })
})
