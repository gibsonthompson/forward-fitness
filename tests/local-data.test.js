import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readLocal, writeLocal, clearLocal, claimOldData, hasDraft, signInName, signOutNotice } from '../src/lib/localData.js'

let store
beforeEach(() => {
  store = new Map()
  vi.stubGlobal('localStorage', { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) })
})
afterEach(() => vi.unstubAllGlobals())

describe('data on the phone', () => {
  it('keeps each account apart', () => {
    writeLocal('ff-draft', 'a', { exercises: [1] })
    expect(hasDraft('a')).toBe(true)
    expect(hasDraft('b')).toBe(false)
    clearLocal('ff-draft', 'b')
    expect(readLocal('ff-draft', 'a', null)).toEqual({ exercises: [1] })
  })
  it('survives broken data', () => {
    store.set('ff-draft:a', '{oops')
    expect(readLocal('ff-draft', 'a', 'x')).toBe('x')
    expect(hasDraft('a')).toBe(false)
  })
  it('gives old data to the person already signed in, once', () => {
    store.set('ff-draft', '{"exercises":[1]}'); store.set('ff-chat', '[1]'); store.set('ff-stopwatch-pending', '[2]')
    claimOldData('a', true)
    claimOldData('b', true)
    expect(hasDraft('a')).toBe(true)
    expect(readLocal('ff-chat', 'a', [])).toEqual([1])
    expect(readLocal('ff-stopwatch-pending', 'a', [])).toEqual([2])
    expect(hasDraft('b')).toBe(false)
    expect(store.has('ff-draft')).toBe(false)
  })
  it('never shows an old chat to someone who just signed in', () => {
    store.set('ff-chat', '[1]'); store.set('ff-draft', '{"exercises":[1]}')
    claimOldData('a', false)
    expect(readLocal('ff-chat', 'a', null)).toBe(null)
    expect(store.has('ff-chat')).toBe(false)
    expect(hasDraft('a')).toBe(true)
  })
  it('does not overwrite newer data with an old copy', () => {
    writeLocal('ff-chat', 'a', ['new']); store.set('ff-chat', '["old"]')
    claimOldData('a', true)
    expect(readLocal('ff-chat', 'a', null)).toEqual(['new'])
  })
})

describe('signing out', () => {
  it('reads the sign-in name from the account', () => {
    expect(signInName({ email: 'sam@callbirdai.com' })).toBe('sam')
    expect(signInName(null)).toBe('')
  })
  it('only stops you when there is something to say', () => {
    expect(signOutNotice({ draft: false, unsent: 0, login: 'sam', handle: 'sam' })).toBe(null)
    expect(signOutNotice({ draft: true, unsent: 0, login: 'sam', handle: 'sam' })).toMatch(/workout in progress/)
    expect(signOutNotice({ draft: false, unsent: 1, login: 'sam', handle: 'sam' })).toMatch(/1 Timer session hasn't/)
    expect(signOutNotice({ draft: false, unsent: 2, login: 'sam', handle: 'sam' })).toMatch(/2 Timer sessions haven't/)
    expect(signOutNotice({ draft: false, unsent: 0, login: 'sam', handle: 'sammy' })).toBe('You sign in with @sam, not @sammy.')
  })
})
