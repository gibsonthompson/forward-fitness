import { describe, it, expect } from 'vitest'
import { workSets, bestSet, getLast, toggleSet, nextSet, cleanExercises } from '../src/lib/sets.js'

const S = (weight, reps, extra) => Object.assign({ weight, reps, warmup: false }, extra)
const W = (date, sets, exerciseId = 'bench') => ({ date, exercises: [{ exerciseId, sets }] })

describe('what counts as a set', () => {
  it('ignores warm-ups and sets with no reps, including old saved ones', () => {
    expect(workSets([S(45, 10, { warmup: true }), S(135, 9), S(135, 0), S(135, '')])).toEqual([S(135, 9)])
    expect(workSets(undefined)).toEqual([])
  })
  it('counts bodyweight sets', () => { expect(workSets([S(0, 12)]).length).toBe(1) })
  it('picks the heaviest set, then the most reps at that weight', () => {
    expect(bestSet([S(135, 10), S(135, 8), S(135, 0), S(95, 20)])).toEqual({ weight: 135, reps: 10 })
    expect(bestSet([S(0, 8), S(0, 12), S(0, 10)])).toEqual({ weight: 0, reps: 12 })
    expect(bestSet([S(135, 0)])).toBe(null)
  })
  it('skips past sessions where the exercise was never done', () => {
    const list = [W('2026-12-01', [S(135, 8)]), W('2026-12-05', [S(135, 0), S(45, 10, { warmup: true })])]
    expect(getLast(list, 'bench').date).toBe('2026-12-01')
    expect(getLast(list, 'squat')).toBe(null)
  })
})

describe('ticking a set', () => {
  const blank = { weight: '135', reps: '', done: false }
  it('fills in the goal, and takes it back out when unticked', () => {
    const on = toggleSet(blank, 9)
    expect(on).toMatchObject({ done: true, reps: '9', filled: '9' })
    expect(toggleSet(on, 9)).toMatchObject({ done: false, reps: '' })
  })
  it('never replaces or removes reps someone typed', () => {
    const on = toggleSet({ ...blank, reps: '7' }, 9)
    expect(on.reps).toBe('7')
    expect(toggleSet(on, 9)).toMatchObject({ done: false, reps: '7' })
    expect(toggleSet({ ...toggleSet(blank, 9), reps: '8' }, 9).reps).toBe('8')
  })
  it('adds a set with the last reps as a goal, not as logged reps', () => {
    expect(nextSet({ weight: '135', reps: '8', goal: 9 })).toMatchObject({ weight: '135', reps: '', goal: 8 })
    expect(nextSet({ weight: '135', reps: '', goal: 9 }).goal).toBe(9)
    expect(nextSet(undefined)).toMatchObject({ weight: '', reps: '', goal: null })
  })
})

describe('saving a workout', () => {
  const planned = (n) => Array.from({ length: n }, () => S('135', '', { done: false, goal: 9, note: '' }))
  const warm = S('45', '10', { warmup: true, planned: true, done: false })

  it('saves only the sets that were done, in the same shape as before', () => {
    const sets = planned(3); sets[0] = toggleSet(sets[0], 9)
    expect(cleanExercises([{ exerciseId: 'bench', sets }])).toEqual({ exercises: [{ exerciseId: 'bench', sets: [{ weight: 135, reps: 9, warmup: false }] }], skipped: 2 })
  })
  it('keeps typed reps even when the set was never ticked', () => {
    expect(cleanExercises([{ exerciseId: 'bench', sets: [S('135', '8', { done: false })] }]).exercises[0].sets.length).toBe(1)
  })
  it('keeps a ticked set with 0 reps and any set with a note', () => {
    const out = cleanExercises([{ exerciseId: 'bench', sets: [S('225', '0', { done: true }), S('225', '', { note: ' shoulder hurt ' })] }])
    expect(out.exercises[0].sets).toEqual([{ weight: 225, reps: 0, warmup: false }, { weight: 225, reps: 0, warmup: false, note: 'shoulder hurt' }])
    expect(out.skipped).toBe(0)
  })
  it('drops a skipped exercise along with the warm-ups copied from last time', () => {
    const out = cleanExercises([{ exerciseId: 'bench', sets: [warm, ...planned(2)] }, { exerciseId: 'squat', sets: [warm, S('225', '5')] }])
    expect(out.exercises.map((e) => e.exerciseId)).toEqual(['squat'])
    expect(out.exercises[0].sets.length).toBe(2) // its warm-up stays, so it loads again next time
    expect(out.skipped).toBe(2)
  })
  it('keeps warm-ups someone typed or ticked, even with no working sets', () => {
    expect(cleanExercises([{ exerciseId: 'bench', sets: [{ ...warm, planned: false }] }]).exercises.length).toBe(1)
    expect(cleanExercises([{ exerciseId: 'bench', sets: [{ ...warm, done: true }] }]).exercises.length).toBe(1)
  })
  it('returns nothing for a workout nobody did', () => {
    expect(cleanExercises([{ exerciseId: 'bench', sets: [warm, ...planned(3)] }]).exercises).toEqual([])
  })
})
