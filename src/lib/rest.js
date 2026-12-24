// The rest timer. It stores the moment rest ends instead of counting ticks, so a locked phone,
// another app or a reload can't slow it down or lose it.
export const DEFAULT_REST = 120;
const KEY = "ff-rest";

/** Rest length from settings. 0 means Off. Anything missing or broken means the default. */
export function restSecondsFrom(value) {
  if (value == null || value === "") return DEFAULT_REST;
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_REST;
}

/** A new rest, or null when the timer is off. */
export function newRest(seconds, now) {
  return seconds > 0 ? { endsAt: now + seconds * 1000, total: seconds } : null;
}

/** Whole seconds left, never below 0. */
export function restLeft(rest, now) {
  if (!rest) return 0;
  return Math.min(rest.total, Math.max(0, Math.ceil((rest.endsAt - now) / 1000)));
}

/** Add or remove seconds. Null when nothing is left. */
export function adjustedRest(rest, delta, now) {
  if (!rest) return null;
  const left = restLeft(rest, now) + delta;
  return left > 0 ? { endsAt: rest.endsAt + delta * 1000, total: Math.max(rest.total, left) } : null;
}

export function saveRest(rest, userId) {
  try {
    if (rest) localStorage.setItem(KEY, JSON.stringify(Object.assign({ userId }, rest)));
    else localStorage.removeItem(KEY);
  } catch (e) { /* storage blocked: the timer still works until a reload */ }
}

/** The rest still running from before a reload, for this person only. */
export function loadRest(userId, now) {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || "null");
    if (r && r.userId === userId && r.total > 0 && r.endsAt > now) return { endsAt: r.endsAt, total: r.total };
  } catch (e) { /* unreadable: no timer */ }
  return null;
}
