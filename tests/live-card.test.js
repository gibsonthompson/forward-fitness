import { describe, it, expect } from 'vitest'
import { workoutCard, applyTaps } from '../src/lib/liveCard.js'

const set = (o) => Object.assign({ weight: '135', reps: '', warmup: false, done: false, goal: 8 }, o)
const card = (exercises) => workoutCard({ owner: 'u', name: 'Push', startedAt: 1, exercises, restSeconds: 90, nameOf: (id) => id.toUpperCase(), goalOf: (_, s) => s.goal || 10 })

describe('lock screen card', () => {
  it('lists what is left, warm-ups numbered on their own', () => {
    const c = card([{ exerciseId: 'bench', sets: [set({ warmup: true, weight: '45', reps: '10', done: true }), set(), set({ reps: '6' })] }, { exerciseId: 'dip', sets: [set({ weight: '', goal: null }), set({ warmup: true, weight: '', reps: '' })] }])
    expect(c.done).toBe(1); expect(c.total).toBe(5)
    expect(c.sets.map((s) => s.exercise + '|' + s.set + '|' + s.detail)).toEqual(['BENCH|Set 1 of 2|135 lbs × 8', 'BENCH|Set 2 of 2|135 lbs × 6', 'DIP|Set 1 of 1|10 reps', 'DIP|Warm-Up 1 of 1|'])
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
})
