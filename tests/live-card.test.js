import { describe, it, expect } from 'vitest'
import { workoutCard, applyTaps, restText } from '../src/lib/liveCard.js'

const set = (o) => Object.assign({ weight: '135', reps: '', warmup: false, done: false, goal: 8 }, o)
const card = (exercises) => workoutCard({ owner: 'u', name: 'Push', startedAt: 1, exercises, restSeconds: 90, nameOf: (id) => id.toUpperCase(), goalOf: (_, s) => s.goal || 10 })

describe('lock screen card', () => {
  it('lists what is left, warm-ups numbered on their own', () => {
    const c = card([{ exerciseId: 'bench', sets: [set({ warmup: true, weight: '45', reps: '10', done: true }), set(), set({ reps: '6' })] }, { exerciseId: 'dip', sets: [set({ weight: '', goal: null }), set({ warmup: true, weight: '', reps: '' })] }])
    expect(c.done).toBe(1); expect(c.restOn).toBe(true); expect(c.total).toBe(5)
    expect(c.sets.map((s) => s.exercise + '|' + s.set + '|' + s.weight + '|' + s.reps)).toEqual(['BENCH|Set 1 of 2|135|8', 'BENCH|Set 2 of 2|135|6', 'DIP|Set 1 of 1|0|10', 'DIP|Warm-Up 1 of 1|0|null'])
  })
  it('follows someone who skips around, then comes back for what they skipped', () => {
    const c = card([{ exerciseId: 'a', sets: [set()] }, { exerciseId: 'b', sets: [set({ done: true }), set()] }, { exerciseId: 'c', sets: [set()] }])
    expect(c.sets.map((s) => s.exercise)).toEqual(['B', 'C', 'A'])
  })
  it('puts taps back into the workout with the reps it showed', () => {
    const draft = { date: 'x', splitId: 's', exercises: [{ exerciseId: 'a', sets: [set(), set({ reps: '5' }), set()] }] }
    const keys = card(draft.exercises).sets
    const out = applyTaps(draft, keys.slice(0, 2))
    expect(out.splitId).toBe('s')
    expect(out.exercises[0].sets.map((s) => [s.done, s.reps])).toEqual([[true, '8'], [true, '5'], [false, '']])
    expect(applyTaps(out, keys.slice(0, 2))).toBe(out) // twice changes nothing, and never unticks
    expect(applyTaps(draft, [{ key: '0-0-other', reps: 8 }])).toBe(draft)
  })
  it('has nothing left when every set is done', () => { expect(card([{ exerciseId: 'a', sets: [set({ done: true })] }]).sets).toEqual([]) })
  it('takes weight and rep changes from the lock screen', () => {
    const draft = { exercises: [{ exerciseId: 'a', sets: [set(), set(), set({ reps: '5' }), set({ done: true })] }] }
    const out = applyTaps(draft, [{ key: '0-0-a', weight: 140, reps: 7 }], [{ key: '0-1-a', weight: 142.5, reps: 9 }, { key: '0-2-a', weight: 135, reps: 6 }, { key: '0-3-a', weight: 1, reps: 1 }]).exercises[0].sets
    expect(out.map((s) => [s.weight, s.reps, s.goal, s.done])).toEqual([['140', '7', 8, true], ['142.5', '', 9, false], ['135', '6', 8, false], ['135', '', 8, true]])
  })
  it('leaves a blank weight blank', () => { expect(applyTaps({ exercises: [{ exerciseId: 'a', sets: [set({ weight: '' })] }] }, [{ key: '0-0-a', weight: 0, reps: 8 }]).exercises[0].sets[0].weight).toBe('') })
  it('says what is next when the rest ends', () => {
    const c = card([{ exerciseId: 'a', sets: [set({ done: true }), set({ weight: '145' })] }, { exerciseId: 'b', sets: [set({ weight: '' })] }])
    expect(restText(c)).toBe('A, 145 lb × 8 reps. Add 10 lb.')
    expect(restText({ ...c, sets: c.sets.slice(1) })).toBe('B, 8 reps.')
    expect(restText(null)).toBe('Time for your next set.')
  })
})
