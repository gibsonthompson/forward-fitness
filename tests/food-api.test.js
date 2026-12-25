import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import handler from '../api/food.js'

const res = () => { const r = { headers: {}, setHeader(k, v) { r.headers[k] = v }, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; return r }
const req = (body, auth = 'Bearer t') => ({ method: 'POST', headers: { authorization: auth }, body })

describe('/api/food', () => {
  let calls
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'k'; process.env.VITE_SUPABASE_URL = 'https://db.test'; process.env.VITE_SUPABASE_ANON_KEY = 'a'
    calls = []
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete process.env.ANTHROPIC_API_KEY })
  const db = (begin) => vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    calls.push([String(url), init && init.body])
    return new Response(JSON.stringify(String(url).includes('iron_ai_begin') ? begin : true), { status: 200, headers: { 'content-type': 'application/json' } })
  }))

  it('needs a login and something to estimate', async () => {
    db({ ok: true })
    expect((await handler(req({ text: 'x' }, ''), res()) , 1)).toBe(1)
    const a = res(); await handler(req({ text: 'x' }, ''), a); expect(a.code).toBe(401)
    const b = res(); await handler(req({}), b); expect(b.code).toBe(400)
    for (const image of ['iVBORw0KGgo', '/9j/<script>', '/9j/' + 'a'.repeat(2_900_000)]) { const c = res(); await handler(req({ image }), c); expect(c.code).toBe(400) }
    expect(calls.length).toBe(0) // nothing was spent
  })
  it('stops at the daily limit before calling the AI', async () => {
    db({ ok: false, reason: 'day', limit: 20, resets_at: new Date(Date.now() + 3600e3).toISOString() })
    const r = res(); await handler(req({ text: 'eggs' }), r)
    expect(r.code).toBe(429); expect(r.body.error).toMatch(/20 meal estimates/)
    expect(calls.length).toBe(1)
    expect(JSON.parse(calls[0][1]).p_feature).toBe('food')
  })
})
