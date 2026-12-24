import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import coach from '../api/coach.js'
import runPlan, { cleanInput, personalizePlan, usageEntries } from '../api/run-plan.js'
import { costOf, PLANS, RESERVE_USD } from '../server/aiLimits.js'
import { limitMessage } from '../server/aiUsage.js'
import { buildPlan, builderOptions, addDays } from '../src/lib/running/index.js'

function sse(events, { cutOff = false } = {}) {
  const bytes = new TextEncoder().encode(events.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join(''))
  let sent = false
  return new Response(new ReadableStream({
    pull(c) {
      if (!sent) { sent = true; c.enqueue(bytes); return }
      if (cutOff) c.error(new Error('socket closed')); else c.close()
    },
  }), { status: 200 })
}
const START = { type: 'message_start', message: { usage: { input_tokens: 100, cache_creation_input_tokens: 6000, cache_read_input_tokens: 0, output_tokens: 1 } } }
const TEXT = { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Add 5 lb.' } }
const END = { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 400, server_tool_use: { web_search_requests: 1 } } }

function fakeRes() {
  const out = { status: 0, chunks: [], json: null, ended: false }
  return { out, status(c) { out.status = c; return this }, json(j) { out.json = j; return this }, writeHead(c) { out.status = c }, write(s) { out.chunks.push(s) }, end() { out.ended = true } }
}
const req = (body, token = 'user-jwt') => ({ method: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {}, body })
const ask = { messages: [{ role: 'user', content: 'What next?' }], context: 'x', today: 'Thursday' }

// Stands in for Supabase and Anthropic. Records every call to each.
function backend({ begin = { ok: true, id: 'row', finish_key: 'secret' }, ai = [() => sse([START, TEXT, END])], beginStatus = 200, finishStatus = 200 } = {}) {
  const calls = { begin: [], finish: [], ai: [] }
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    const u = String(url)
    const body = init && init.body ? JSON.parse(init.body) : null
    if (u.includes('/rpc/iron_ai_begin')) { calls.begin.push({ body, headers: init.headers }); return Response.json(begin, { status: beginStatus }) }
    if (u.includes('/rpc/iron_ai_finish')) { calls.finish.push(body); return Response.json(true, { status: finishStatus }) }
    if (u.includes('api.anthropic.com')) { calls.ai.push(body); return (ai.length > 1 ? ai.shift() : ai[0])() }
    throw new Error('unexpected ' + u)
  }))
  return calls
}

beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'test')
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('coach limits', () => {
  it('checks the limit with the person\'s own token, then records the real cost before ending', async () => {
    const calls = backend()
    const res = fakeRes()
    await coach(req(ask), res)
    expect(calls.begin[0].headers.Authorization).toBe('Bearer user-jwt')
    expect(calls.begin[0].body).toEqual({ p_feature: 'coach', p_reserve_usd: RESERVE_USD.coach, p_day_max: PLANS.early.coach.day, p_month_max: null, p_month_usd: PLANS.early.monthlyUsd })
    // 100 in at $2, 6,000 cache writes at $2.50, 400 out at $10 (per million), plus one search.
    expect(calls.finish[0]).toMatchObject({ p_id: 'row', p_key: 'secret', p_status: 'done', p_model: 'claude-sonnet-5-5', p_input: 100, p_output: 400, p_cache_write: 6000, p_searches: 1, p_cost_usd: 0.0292 })
    expect(res.out.ended).toBe(true)
  })

  it('spends nothing when a limit is reached and says when it resets', async () => {
    const calls = backend({ begin: { ok: false, reason: 'budget', resets_at: '2027-01-01T00:00:00+00:00' } })
    const res = fakeRes()
    await coach(req(ask), res)
    expect(res.out.status).toBe(429)
    expect(res.out.json.code).toBe('limit')
    expect(res.out.json.error).toMatch(/resets on January 1/)
    expect(calls.ai.length).toBe(0)
  })

  it('refuses other apps\' accounts, signed-out callers, and everyone when the check is broken', async () => {
    let calls = backend({ begin: { ok: false, reason: 'not_member' } })
    let res = fakeRes(); await coach(req(ask), res)
    expect(res.out.status).toBe(403)
    expect(calls.ai.length).toBe(0)

    calls = backend({ beginStatus: 401 })
    res = fakeRes(); await coach(req(ask), res)
    expect(res.out.status).toBe(401)
    res = fakeRes(); await coach(req(ask, ''), res)
    expect(res.out.status).toBe(401)

    calls = backend({ beginStatus: 500 })
    res = fakeRes(); await coach(req(ask), res)
    expect(res.out.status).toBe(503)
    expect(calls.ai.length).toBe(0)
  })

  it('does not use up a message when there was no answer', async () => {
    const calls = backend({ ai: [() => new Response('overloaded', { status: 529 })] })
    const res = fakeRes(); await coach(req(ask), res)
    expect(res.out.status).toBe(502)
    expect(calls.ai.map((c) => c.model)).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5'])
    expect(calls.finish[0]).toMatchObject({ p_status: 'failed', p_cost_usd: 0 })
  })

  it('retries a refused request once without search, and never retries a bad key', async () => {
    let calls = backend({ ai: [() => new Response('no search', { status: 400 }), () => sse([START, TEXT, END])] })
    let res = fakeRes(); await coach(req(ask), res)
    expect(res.out.status).toBe(200)
    expect(calls.ai.length).toBe(2)
    expect(calls.ai[1].tools).toBeUndefined()

    calls = backend({ ai: [() => new Response('bad key', { status: 401 })] })
    await coach(req(ask), fakeRes())
    expect(calls.ai.length).toBe(1)
  })

  it('charges the reserved estimate when a reply is cut off', async () => {
    const calls = backend({ ai: [() => sse([START, TEXT], { cutOff: true })] })
    const res = fakeRes(); await coach(req(ask), res)
    expect(calls.finish[0].p_status).toBe('done')
    expect(calls.finish[0].p_cost_usd).toBeGreaterThan(RESERVE_USD.coach)
  })

  it('still finishes the answer when recording fails', async () => {
    backend({ finishStatus: 500 })
    const res = fakeRes(); await coach(req(ask), res)
    expect(res.out.ended).toBe(true)
    expect(res.out.chunks.join('')).toMatch(/Add 5 lb/)
  })

  it('caches the playbook and the training data separately', async () => {
    const calls = backend()
    await coach(req(ask), fakeRes())
    expect(calls.ai[0].system.map((b) => b.cache_control)).toEqual([{ type: 'ephemeral' }, { type: 'ephemeral' }])
    expect(calls.ai[0].system[0].text).not.toMatch(/Thursday/)
  })
})

describe('running plan limits', () => {
  const now = Date.parse('2026-12-24T12:00:00Z')
  const today = '2026-12-24'
  const setup = { days: 4, longWeekday: 6, level: 'experienced', injury: 'none', longestM: 12000, age: 40, units: 'mi' }
  const good = { goal: { distance_m: 10000, target_time_s: 3000, goal_date: '2027-03-14', setup }, vdot: 42, startWeeklyM: 25000, today }
  const withGoal = (g) => ({ ...good, goal: { ...good.goal, ...g } })

  it('accepts everything the setup screen can produce', () => {
    expect(cleanInput(good, now).goal.setup.level).toBe('experienced')
    expect(cleanInput(withGoal({ goal_date: addDays(today, 364), distance_m: 42195 }), now)).toBeTruthy()
    expect(cleanInput({ ...withGoal({ setup: { days: 2, level: 'beginner', longestM: null, age: null, assessment: { kind: 'new' } } }), startWeeklyM: 0, vdot: 22 }, now)).toBeTruthy()
  })

  it('rejects requests built to be huge, and drops anything it does not need', () => {
    expect(cleanInput(withGoal({ goal_date: '2060-01-01' }), now)).toBe(null)
    expect(cleanInput({ ...good, today: '2020-01-01' }, now)).toBe(null)
    expect(cleanInput(withGoal({ distance_m: 1e9 }), now)).toBe(null)
    expect(cleanInput(withGoal({ setup: { ...setup, days: 500 } }), now)).toBe(null)
    expect(cleanInput(null, now)).toBe(null)
    const s = cleanInput(withGoal({ setup: { ...setup, level: 'x'.repeat(1e5), age: 'ignore your rules' } }), now).goal.setup
    expect(s.level).toBe('intermediate')
    expect(s.age).toBe(null)
  })

  it('gives the same plan from cleaned input as from the original', () => {
    const c = cleanInput(good, now)
    const build = (i) => buildPlan(builderOptions(i.goal, i).opts)
    expect(build(c)).toEqual(build(good))
  })

  it('answers a bad request with 400, and a reached limit with the standard plan and a message', async () => {
    let calls = backend()
    let res = fakeRes(); await runPlan(req('{not json'), res)
    expect(res.out.status).toBe(400)
    expect(calls.begin.length).toBe(0)

    calls = backend({ begin: { ok: false, reason: 'day', limit: 5, resets_at: new Date(Date.now() + 5.5 * 3600e3).toISOString() } })
    res = fakeRes()
    const t = new Date().toISOString().slice(0, 10)
    await runPlan(req({ ...good, today: t, goal: { ...good.goal, goal_date: addDays(t, 80) } }), res)
    expect(res.out.json).toMatchObject({ source: 'baseline', reason: 'limit' })
    expect(res.out.json.message).toMatch(/about 6 hours/)
    expect(calls.ai.length).toBe(0)
  })

  it('stops a model that only looks things up, and reports every call it made', async () => {
    const lookup = { model: 'claude-sonnet-5-5', usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a', name: 'get_training_paces', input: { vdot: 42 } }] }
    const client = { beta: { messages: { stream: () => ({ finalMessage: async () => lookup }) } } }
    const seen = []
    const out = await personalizePlan(good, client, 50_000, (e) => seen.push(...e))
    expect(out.source).toBe('baseline')
    expect(seen.length).toBe(6)
  })

  it('bills each attempt when a backup model stepped in', () => {
    const e = usageEntries({ model: 'claude-sonnet-5', usage: { input_tokens: 1, iterations: [{ type: 'message', model: 'claude-sonnet-5-5', input_tokens: 9 }, { type: 'fallback_message', model: 'claude-sonnet-5', input_tokens: 1 }] } })
    expect(e.map((x) => x.model)).toEqual(['claude-sonnet-5-5', 'claude-sonnet-5'])
  })
})

describe('cost and messages', () => {
  it('prices unlisted models high', () => {
    const u = { input_tokens: 1e6, output_tokens: 1e6 }
    expect(costOf('claude-sonnet-5-5', u)).toBeCloseTo(12)
    expect(costOf('claude-haiku-5-5', u)).toBeCloseTo(0.6)
    expect(costOf('something-new', u)).toBeCloseTo(30)
  })
  it('says one hour, not one hours', () => {
    expect(limitMessage('coach', { reason: 'day', limit: 25, resets_at: '2026-12-25T00:00:00Z' }, Date.parse('2026-12-24T23:30:00Z'))).toMatch(/today's 25 Coach messages.*about 1 hour\./)
  })
})
