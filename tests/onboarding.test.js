import { describe, it, expect } from 'vitest'
import { buildProgram, homeOrder, fromWebsite, needsOnboarding, swapExercises, GOALS } from '../src/lib/onboarding.js'
import { findEx } from '../src/data/exercises.js'
import { cleanTarget } from '../src/lib/lifting.js'

describe('program from setup answers', () => {
  it('gives every choice a usable week', () => {
    for (let n = 1; n <= 6; n++) for (const equipment of ['gym', 'barbell', 'dumbbells']) for (const level of ['new', 'some', 'experienced']) for (const goals of [['strength'], ['muscle', 'strength'], []]) {
      const liftDays = [0, 1, 2, 3, 4, 5].slice(0, n)
      const p = buildProgram({ liftDays, equipment, goals, level })
      expect(p.schedule.filter((d) => d !== 'rest').length).toBe(n)
      for (const id of p.schedule) if (id !== 'rest') expect(p.splits.some((s) => s.id === id)).toBe(true)
      expect(new Set(p.splits.map((s) => s.name)).size).toBe(p.splits.length)
      for (const s of p.splits) {
        expect(s.exercises.length, s.name + ' ' + equipment).toBeGreaterThanOrEqual(3)
        expect(new Set(s.exercises).size).toBe(s.exercises.length)
        for (const id of s.exercises) expect(findEx(id), id).toBeTruthy()
        for (const id in s.targets) expect(cleanTarget(s.targets[id], findEx(id))).toEqual(s.targets[id]) // the app reads them back unchanged
      }
    }
  })
  it('puts heavy sets on big lifts only when strength outranks muscle', () => {
    const t = (goals, level = 'some') => buildProgram({ liftDays: [0, 2, 4], equipment: 'gym', goals, level }).splits[0].targets
    expect(t(['strength', 'muscle']).squat).toEqual({ sets: 4, repLow: 4, repHigh: 6 })
    expect(t(['strength'])['lateral-raise']).toBeUndefined()
    expect(t(['muscle', 'strength'])).toEqual({})
    expect(t(['strength'], 'new').squat.sets).toBe(2)
  })
  it('skips lifting when no days are picked, and keeps dumbbell plans dumbbell only', () => {
    expect(buildProgram({ liftDays: [], equipment: 'gym' })).toBe(null)
    expect(swapExercises(['squat', 'bench', 'cable-row', 'lateral-raise', 'hammer-curl'], 'dumbbells')).toEqual(['goblet-squat', 'db-bench', 'db-row', 'lateral-raise', 'hammer-curl'])
  })
  it('orders Home by goals', () => {
    expect(homeOrder(['run', 'muscle'])).toEqual(['run', 'lift', 'food'])
    expect(homeOrder(['fatloss'])).toEqual(['food', 'lift', 'run'])
    expect(homeOrder()).toEqual(['lift', 'run', 'food'])
    expect(GOALS.length % 2).toBe(0)
  })
  it('reads the website answers and ignores junk', () => {
    expect(fromWebsite({ goal: 'strength', level: 'new', days: '4' })).toEqual({ goals: ['strength'], level: 'new', liftDays: [0, 1, 3, 4] })
    expect(fromWebsite({ goal: 'x' })).toEqual({ goals: [], level: null, liftDays: null })
  })
  it('only asks people with nothing set up', () => {
    expect(needsOnboarding({ profile: { activeSplits: [] }, workouts: [] })).toBe(true)
    expect(needsOnboarding({ profile: { activeSplits: [] }, workouts: [{}] })).toBe(false)
    expect(needsOnboarding({ profile: { activeSplits: [{}] }, workouts: [] })).toBe(false)
    expect(needsOnboarding({ profile: { onboardedAt: 'x' }, workouts: [] })).toBe(false)
  })
})
