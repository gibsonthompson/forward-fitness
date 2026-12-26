import { supabase } from "../supabaseClient";

export function withTimeout(promise, ms) {
  let t;
  const late = new Promise((_, no) => { t = setTimeout(() => no(new Error("Load failed")), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(t));
}

/**
 * Throws unless requests will go out as this person. With no connection an old sign-in can't renew,
 * and requests would go out signed out and come back empty instead of failing.
 */
export async function signedIn(userId) {
  const { data } = await supabase.auth.getSession();
  if (!data.session || (userId && data.session.user.id !== userId)) throw new Error("Load failed");
}

/** The sign-in kept on this phone. Supabase reports nobody signed in when it can't renew offline, but only deletes this on a real sign-out. */
export function keptSession() {
  try {
    const s = JSON.parse(localStorage.getItem(supabase.auth.storageKey) || "null");
    return s && s.refresh_token && s.user && s.user.id ? s : null;
  } catch (e) { return null; }
}

/** Words for a failed save. Browsers describe a lost connection in ways nobody would understand. */
export function whyFailed(e) {
  const m = String((e && e.message) || "");
  if (!m || /load failed|failed to fetch|network|timed? ?out|connection/i.test(m) || (typeof navigator !== "undefined" && navigator.onLine === false)) return "check your connection and try again";
  return m;
}
