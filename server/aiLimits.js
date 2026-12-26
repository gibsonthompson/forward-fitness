// Every AI limit lives here. The server reads this file on each request, so changing a number needs
// a web deploy but never an App Store update. See docs/PRO-PLAN.md.
//
// day / month: how many requests in a UTC day or calendar month. Leave out for no limit of that kind.
// monthlyUsd: the most one person's AI use may cost us in a month, across every feature.

export const PLANS = {
  // In use now. Everyone gets everything while the app is being tested.
  early: { monthlyUsd: 2, coach: { day: 25 }, run_plan: { day: 5 }, food: { day: 20 }, route: { day: 10 } },
  // Not in use until Pro launches.
  free: { monthlyUsd: 0.5, coach: { month: 5 }, run_plan: { month: 1 }, food: { month: 10 }, route: { month: 1 } },
  pro: { monthlyUsd: 2, coach: { day: 40 }, run_plan: { day: 5 }, food: { day: 20 }, route: { day: 10 } },
}

// Held against the budget while a request is running, then replaced by the real cost.
export const RESERVE_USD = { coach: 0.05, run_plan: 0.25, food: 0.03, route: 0.005 }

// When Pro launches, look the person up in iron_entitlements here and return 'pro' or 'free'.
// Never read this from the app or from iron_profiles.settings: people can edit both.
export function planFor() {
  return PLANS.early
}

// Dollars per million tokens. Haiku 5.5 rates are for prompts up to 100K tokens, well above ours.
const PRICES = {
  'claude-sonnet-5-6': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-sonnet-5': { in: 2, out: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
}
// An unlisted model is priced high on purpose, so a missing entry can't hide real cost.
const UNKNOWN_PRICE = { in: 5, out: 25, cacheRead: 0.5, cacheWrite: 6.25 }
const USD_PER_SEARCH = 0.01

/** Cost in dollars of one `usage` object from the Messages API. */
export function costOf(model, usage) {
  const u = usage || {}
  const p = PRICES[model] || UNKNOWN_PRICE
  const tokens = (u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out
    + (u.cache_read_input_tokens || 0) * p.cacheRead + (u.cache_creation_input_tokens || 0) * p.cacheWrite
  return tokens / 1e6 + ((u.server_tool_use && u.server_tool_use.web_search_requests) || 0) * USD_PER_SEARCH
}
