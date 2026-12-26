// Deleting an account, through the ff-delete-account edge function. It removes the photos, every row and
// the login on the server. Then nothing of theirs is left on this phone either.
import { supabase } from "../supabaseClient";
import { signedIn, withTimeout } from "./signedIn";
import { forgetCopies } from "./phoneCopy";

const GOODBYE = "ff-goodbye";

/** Throws with words for the person when it didn't finish. Trying again is always safe. */
export async function deleteAccount(userId) {
  await withTimeout(signedIn(userId), 10000);
  const { data } = await supabase.auth.getSession();
  const res = await withTimeout(fetch(import.meta.env.VITE_SUPABASE_URL + "/functions/v1/ff-delete-account", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: "Bearer " + data.session.access_token },
    body: JSON.stringify({ confirm: "delete" }),
  }), 45000);
  if (res.ok) return;
  if (res.status === 401) {
    // Already gone: the last try worked, but its answer never got back to the phone.
    const { error } = await supabase.auth.getUser();
    if (error && error.code === "user_not_found") return;
    throw new Error("Sign out and back in, then try again.");
  }
  const body = await res.json().catch(() => ({}));
  throw new Error(body.error || "Your account wasn't deleted. Please try again.");
}

/** Everything saved under this account on this phone. Every such key ends with the account's ID. */
export async function wipePhone(userId) {
  try {
    for (const k of Object.keys(localStorage)) if (k.endsWith(":" + userId)) localStorage.removeItem(k);
    for (const k of ["ff-rest", "ff-onboarding", "ff-invite", "ff-share-look"]) localStorage.removeItem(k);
  } catch (e) { /* storage blocked */ }
  await withTimeout(forgetCopies(userId), 3000).catch(() => {});
}

/** The login no longer exists, so signing out can fail on the server. It has to end on this phone regardless. */
export async function leaveForGood() {
  try { sessionStorage.setItem(GOODBYE, "1"); } catch (e) { /* no message, nothing else */ }
  try { await withTimeout(supabase.auth.signOut({ scope: "local" }), 5000); } catch (e) { /* checked next */ }
  if (localStorage.getItem(supabase.auth.storageKey)) { localStorage.removeItem(supabase.auth.storageKey); window.location.reload(); }
}

/** True once, on the sign-in screen after an account was deleted. */
export function takeGoodbye() {
  try { const v = sessionStorage.getItem(GOODBYE); sessionStorage.removeItem(GOODBYE); return !!v; } catch (e) { return false; }
}
