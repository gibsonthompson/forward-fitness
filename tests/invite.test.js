import { beforeEach, expect, it, vi } from 'vitest'
import { inviteUrl, takeInvite } from '../src/lib/invite.js'

const store = {}
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v }, removeItem: (k) => { delete store[k] } })
})

it('links to a clean username', () => {
  expect(inviteUrl(' Sam.Lifts ')).toBe('https://forwardfitness.app/invite/sam.lifts')
})
it('gives the invite once', () => {
  store['ff-invite'] = JSON.stringify({ from: 'Sam', at: 1000 })
  expect(takeInvite(2000)).toBe('sam')
  expect(takeInvite(2000)).toBe(null)
})
it('ignores old, broken and empty invites', () => {
  for (const v of [JSON.stringify({ from: 'sam', at: 0 }), '{oops', JSON.stringify({ from: '<>', at: 40 * 864e5 }), JSON.stringify({ at: 40 * 864e5 })]) {
    store['ff-invite'] = v
    expect(takeInvite(40 * 864e5)).toBe(null)
  }
})
