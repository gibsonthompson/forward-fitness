import { describe, it, expect } from 'vitest'
import { mondayStr, rank, topThree, winners, sharedLifts, calendar, planFromPost, distText } from '../src/lib/leaderboard'

const people = { me: { user_id: 'me', username: 'gib' }, a: { user_id: 'a', username: 'amy' }, b: { user_id: 'b', username: 'bo' }, c: { user_id: 'c', username: 'cat' }, d: { user_id: 'd', username: 'dan' } }
const row = (user_id, lifts, runs = 0, metres = 0, weeks = 0) => ({ user_id, lifts, runs, metres, weeks })

describe('weeks', () => {
  it('start on Monday, Sunday included', () => {
    expect(mondayStr(0, new Date(2026, 11, 27, 23))).toBe('2026-12-21')
    expect(mondayStr(0, new Date(2026, 11, 28, 0, 5))).toBe('2026-12-28')
    expect(mondayStr(1, new Date(2026, 11, 28))).toBe('2026-12-21')
  })
})

describe('ranking', () => {
  const r = rank([row('a', 3, 1), row('b', 2), row('me', 4), row('c', 0), row('d', 1)], 'workouts', people, 'me', 'mi')
  it('shares places on a tie, puts you first in it, and gives no place for nothing', () => {
    expect(r.map((x) => [x.person.username, x.place])).toEqual([['gib', 1], ['amy', 1], ['bo', 3], ['dan', 4], ['cat', null]])
    expect(r[1].sub).toBe('3 lifts, 1 run')
  })
  it('keeps you in the short list when you are further down', () => {
    const low = rank([row('a', 5), row('b', 4), row('c', 3), row('d', 2), row('me', 1)], 'workouts', people, 'me', 'mi')
    expect(topThree(low).map((x) => x.person.username)).toEqual(['amy', 'bo', 'gib'])
    expect(topThree(low)[2].place).toBe(5)
  })
  it('names winners', () => {
    expect(winners(r).text).toBe('You and @amy')
    expect(winners(rank([row('me', 0)], 'workouts', people, 'me', 'mi'))).toBe(null)
  })
  it('ties distances that read the same', () => {
    const d = rank([row('a', 0, 1, 8047), row('b', 0, 1, 8050)], 'distance', people, 'me', 'mi')
    expect(d.map((x) => x.place)).toEqual([1, 1])
    expect(d[0].text).toBe('5 mi')
    expect(distText(1609344 * 1.2, 'mi')).toBe('1,200 mi')
  })
  it('leaves out anyone not loaded yet', () => { expect(rank([row('zzz', 9)], 'workouts', people, 'me', 'mi')).toEqual([]) })
})

describe('comparing lifts', () => {
  it('matches library lifts by id and their own by name', () => {
    const nameOf = (id) => ({ bench: 'Bench Press' })[id] || null
    const mine = [{ id: 'bench', best: 200 }, { id: 'custom-1', name: 'Sled Push', best: 90 }, { id: 'custom-2', name: 'Only Mine', best: 5 }]
    const theirs = [{ id: 'custom-1', name: 'Something Else', best: 1 }, { id: 'custom-9', name: 'sled push', best: 100 }, { id: 'bench', best: 180 }]
    expect(sharedLifts(mine, theirs, nameOf).map((x) => [x.name, x.them.best])).toEqual([['Bench Press', 180], ['Sled Push', 100]])
  })
})

describe('calendar', () => {
  it('is 12 weeks ending this week', () => {
    const c = calendar([{ date: '2026-12-22', kind: 'lift' }, { date: '2026-12-22', kind: 'run' }], '2026-12-21', '2026-12-23')
    expect(c).toHaveLength(12)
    expect(c[11][1]).toEqual({ date: '2026-12-22', lift: true, run: true, future: false })
    expect(c[11][3].future).toBe(true)
    expect(c[0][0].date).toBe('2026-10-05')
  })
})

describe('saving a friend\'s workout', () => {
  const base = { title: 'Leg Day', from: 'amy', names: [], exercises: [{ id: 'squat', name: 'Squat' }, { id: 'mine-1', name: 'Sled Push' }], target: () => ({ sets: 3, repLow: 8, repHigh: 12 }), group: (n, g) => g, area: () => 'lower', stamp: 7 }
  it('uses your exercises, and adds only what is missing', () => {
    const { split, added } = planFromPost({ ...base, plan: [{ id: 'squat', sets: 5 }, { id: 'x', name: 'sled push', sets: 2 }, { id: 'y', name: 'Yoke Walk', group: 'Quads', sets: 40 }, { id: 'gone', sets: 3 }, { id: 'squat', sets: 1 }] })
    expect(split.exercises).toEqual(['squat', 'mine-1', 'custom-ex-7-0'])
    expect(split.targets.squat).toEqual({ sets: 5, repLow: 8, repHigh: 12 })
    expect(split.targets['custom-ex-7-0'].sets).toBe(10)
    expect(added).toEqual([{ id: 'custom-ex-7-0', name: 'Yoke Walk', group: 'Quads', area: 'lower', custom: true }])
  })
  it('never reuses a name', () => {
    const names = ['leg day']; const go = () => planFromPost({ ...base, names, plan: [{ id: 'squat', sets: 3 }] }).split.name
    expect(go()).toBe('Leg Day From @amy'); names.push('Leg Day From @amy')
    expect(go()).toBe('Leg Day From @amy 2')
  })
})
