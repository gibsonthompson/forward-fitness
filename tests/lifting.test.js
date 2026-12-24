import { describe, it, expect } from 'vitest'
import { recommend, plannedSets, weightStep, workSetsOf } from '../src/lib/progression.js'
import { cleanTarget, defaultTarget, estimateStartWeight, targetLabel, guessGroup } from '../src/lib/lifting.js'

const bench = { id: 'bench', name: 'Bench Press', group: 'Chest', area: 'upper' }
const squat = { id: 'squat', name: 'Squat', group: 'Quads', area: 'lower' }
const T = { sets: 3, repLow: 6, repHigh: 10 }
// A session from reps, all at one weight.
const day = (date, weight, reps, id = 'bench') => ({ date, exercises: [{ exerciseId: id, sets: reps.map((r) => ({ weight, reps: r, warmup: false })) }] })

describe('what to do next', () => {
  it('has no goal for a new exercise', () => {
    expect(recommend(bench, [], T).kind).toBe('first')
    expect(recommend(bench, [day('2026-12-01', 135, [0, 0])], T).kind).toBe('first')
  })
  it('adds weight once every set reaches the top of the range', () => {
    expect(recommend(bench, [day('2026-12-01', 135, [10, 10, 10])], T)).toMatchObject({ kind: 'add-weight', weight: 140, repGoal: 6 })
    expect(recommend(squat, [day('2026-12-01', 225, [10, 11, 10], 'squat')], T).weight).toBe(235)
  })
  it('keeps the weight when only some sets got there', () => {
    expect(recommend(bench, [day('2026-12-01', 135, [10, 9, 8])], T)).toMatchObject({ kind: 'add-reps', weight: 135, repGoal: 10 })
  })
  it('asks for one more rep in the middle of the range', () => {
    expect(recommend(bench, [day('2026-12-01', 135, [8, 8, 7])], T)).toMatchObject({ kind: 'add-reps', weight: 135, repGoal: 9, beat: 8 })
  })
  it('lightens a weight that is too heavy for the range', () => {
    expect(recommend(bench, [day('2026-12-01', 200, [4, 3, 3])], T)).toMatchObject({ kind: 'lighten', weight: 180, repGoal: 6 })
  })
  it('notices three sessions with no progress', () => {
    const w = ['01', '03', '05'].map((d) => day('2026-12-' + d, 135, [8, 8, 8]))
    expect(recommend(bench, w, T)).toMatchObject({ kind: 'stalled', weight: 135, repGoal: 9, reset: 120 })
    w[2] = day('2026-12-05', 135, [9, 8, 8])
    expect(recommend(bench, w, T).kind).toBe('add-reps')
  })
  it('ignores warm-ups, sets never done, and sessions that were skipped', () => {
    const w = [day('2026-12-01', 135, [10, 10, 10]), day('2026-12-03', 135, [0, 0, 0])]
    w[0].exercises[0].sets.push({ weight: 185, reps: 3, warmup: true }, { weight: 145, reps: 0, warmup: false })
    expect(recommend(bench, w, T)).toMatchObject({ kind: 'add-weight', weight: 140, lastDate: '2026-12-01' })
  })
  it('uses the later of two sessions on one day', () => {
    expect(recommend(bench, [day('2026-12-01', 135, [8]), day('2026-12-01', 145, [8])], T).weight).toBe(145)
  })
  it('follows a changed rep range', () => {
    const w = [day('2026-12-01', 135, [10, 10, 10])]
    expect(recommend(bench, w, { sets: 3, repLow: 10, repHigh: 15 })).toMatchObject({ kind: 'add-reps', repGoal: 11 })
  })
  it('uses sensible jumps', () => {
    expect([weightStep(squat, 225), weightStep(squat, 95), weightStep(bench, 135), weightStep(bench, 20)]).toEqual([10, 5, 5, 2.5])
  })
  // Known gap, audit finding 18. Change this test when bodyweight goals are built.
  it('gives bodyweight sets no goal yet', () => {
    expect(workSetsOf([{ weight: 0, reps: 10 }])).toEqual([])
  })
})

describe('today\'s rows', () => {
  it('starts every working set blank, with the goal beside it', () => {
    const w = [day('2026-12-01', 135, [9, 8, 7])]
    const rows = plannedSets(recommend(bench, w, T), w[0].exercises[0].sets, 3)
    expect(rows.map((r) => [r.weight, r.reps, r.goal, r.done])).toEqual([['135', '', 10, false], ['135', '', 9, false], ['135', '', 8, false]])
  })
  it('brings last time\'s warm-ups back, marked as copied', () => {
    const sets = [{ weight: 45, reps: 10, warmup: true }, { weight: 135, reps: 8, warmup: false }]
    const rows = plannedSets(recommend(bench, [{ date: '2026-12-01', exercises: [{ exerciseId: 'bench', sets }] }], T), sets, 3)
    expect(rows.length).toBe(4)
    expect(rows[0]).toMatchObject({ warmup: true, planned: true, reps: '10', done: false })
  })
})

describe('targets and starting weights', () => {
  it('cleans up whatever was saved', () => {
    expect(cleanTarget({ sets: 99, repLow: 12, repHigh: 8 }, bench)).toEqual({ sets: 10, repLow: 8, repHigh: 12 })
    expect(cleanTarget(null, bench)).toEqual(defaultTarget(bench))
    expect(targetLabel({ sets: 3, repLow: 5, repHigh: 5 })).toBe('3 × 5')
  })
  it('estimates a first weight from a related lift, and never from skipped sets', () => {
    const incline = { id: 'incline-bench', name: 'Incline Bench', group: 'Chest' }
    const est = estimateStartWeight(incline, [day('2026-12-01', 185, [8, 8])], [bench, incline])
    expect(est.from).toBe('Bench Press')
    expect(est.weight).toBeGreaterThan(100)
    expect(est.weight).toBeLessThan(185)
    expect(estimateStartWeight(incline, [day('2026-12-01', 185, [0])], [bench, incline])).toBe(null)
  })
  it('guesses a muscle group from a typed name', () => {
    expect(guessGroup('Seated Leg Curl', 'Chest')).toBe('Hamstrings')
    expect(guessGroup('Zottman Curl', 'Chest')).toBe('Biceps')
    expect(guessGroup('Mystery', 'Chest')).toBe('Chest')
  })
})
