// Checks and records AI use for the API functions. Lives outside api/ so Vercel doesn't publish it.
// The database side is supabase/migrations/20261224_iron_ai_usage.sql.
import { planFor, RESERVE_USD, costOf } from './aiLimits.js'

const NAMES = { coach: 'Coach messages', run_plan: 'personalized running plans', food: 'meal estimates', route: 'route requests' }

export function bearer(req) {
  return String((req.headers && req.headers.authorization) || '').replace(/^Bearer\s+/i, '').trim()
}

async function rpc(token, name, args) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !anon) throw new Error('Supabase is not configured')
  const r = await fetch(url + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: anon, Authorization: 'Bearer ' + token },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  })
  if (r.status === 401 || r.status === 403) return { ok: false, reason: 'signed_out' }
  if (!r.ok) throw new Error(name + ' ' + r.status + ' ' + (await r.text()).slice(0, 200))
  return r.json()
}

/** Plain-language message for someone who has reached a limit. Says when it resets. */
export function limitMessage(feature, out, now = Date.now()) {
  const reset = new Date(out.resets_at)
  if (out.reason === 'day') {
    const hours = Math.max(1, Math.ceil((reset - now) / 3600e3))
    return `You've used today's ${out.limit} ${NAMES[feature]}. You can use more in about ${hours} ${hours === 1 ? 'hour' : 'hours'}. Everything else still works.`
  }
  const date = reset.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
  const what = out.reason === 'month' ? `this month's ${out.limit} ${NAMES[feature]}` : "this month's AI limit"
  return `You've used ${what}. It resets on ${date}. Everything else still works.`
}

/**
 * Call before spending anything on AI.
 * Returns { ok: true, finish } or { ok: false, status, body } ready to send back.
 * If the check itself fails, the request is refused: a broken limit must not mean no limit.
 */
export async function beginAi(req, feature) {
  const token = bearer(req)
  if (!token) return { ok: false, status: 401, body: { error: 'Please sign in again.', code: 'signed_out' } }
  const plan = planFor()
  const max = plan[feature]
  let out
  try {
    out = await rpc(token, 'iron_ai_begin', {
      p_feature: feature, p_reserve_usd: RESERVE_USD[feature],
      p_day_max: max.day ?? null, p_month_max: max.month ?? null, p_month_usd: plan.monthlyUsd,
    })
  } catch (e) {
    console.error('ai limit check', e && e.message)
    return { ok: false, status: 503, body: { error: 'This is unavailable right now. Try again in a moment.', code: 'unavailable' } }
  }
  if (!out.ok) {
    if (out.reason === 'signed_out') return { ok: false, status: 401, body: { error: 'Please sign in again.', code: 'signed_out' } }
    if (out.reason === 'not_member') return { ok: false, status: 403, body: { error: 'This needs a Forward Fitness account.', code: 'not_member' } }
    return { ok: false, status: 429, body: { error: limitMessage(feature, out), code: 'limit', resets_at: out.resets_at } }
  }

  /**
   * Record what was used. entries: [{ model, usage }], one per model call.
   * failed: the person got no answer, so it doesn't count as a message.
   * unknown: a call was cut off before reporting its usage, so the reserved estimate is added.
   */
  async function finish({ entries = [], failed = false, unknown = false }) {
    const sum = (f) => entries.reduce((t, e) => t + (f(e.usage || {}) || 0), 0)
    const cost = entries.reduce((t, e) => t + costOf(e.model, e.usage), 0) + (unknown ? RESERVE_USD[feature] : 0)
    try {
      await rpc(token, 'iron_ai_finish', {
        p_id: out.id, p_key: out.finish_key, p_status: failed ? 'failed' : 'done',
        p_model: entries.length ? entries[entries.length - 1].model : null,
        p_input: sum((u) => u.input_tokens), p_output: sum((u) => u.output_tokens),
        p_cache_read: sum((u) => u.cache_read_input_tokens), p_cache_write: sum((u) => u.cache_creation_input_tokens),
        p_searches: sum((u) => u.server_tool_use && u.server_tool_use.web_search_requests),
        p_cost_usd: Math.round(cost * 1e6) / 1e6,
      })
    } catch (e) {
      // The reserved estimate stays on the row, so the use still counts.
      console.error('ai usage not recorded', e && e.message)
    }
  }
  return { ok: true, finish }
}
