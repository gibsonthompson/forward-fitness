// What the app keeps on the phone. Every key ends with the account it belongs to, so two people
// can share a phone without seeing or uploading each other's data.
const NAMES = ["ff-draft", "ff-chat", "ff-lap-timer", "ff-stopwatch-pending"];
const keyFor = (name, userId) => name + ":" + userId;

export function readLocal(name, userId, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(keyFor(name, userId)) || "null");
    return v == null ? fallback : v;
  } catch (e) { return fallback; }
}

export function writeLocal(name, userId, value) {
  try { localStorage.setItem(keyFor(name, userId), JSON.stringify(value)); return true; } catch (e) { return false; }
}

export function clearLocal(name, userId) {
  try { localStorage.removeItem(keyFor(name, userId)); } catch (e) { /* storage blocked */ }
}

/**
 * Older versions kept one shared copy with no owner. Give it to the person signed in, once.
 * wasSignedIn: they were already signed in when the app opened. If not, the old chat could be
 * someone else's, so it's deleted instead.
 */
export function claimOldData(userId, wasSignedIn) {
  for (const name of NAMES) {
    try {
      const old = localStorage.getItem(name);
      if (old == null) continue;
      const mine = keyFor(name, userId);
      if (!(name === "ff-chat" && !wasSignedIn) && localStorage.getItem(mine) == null) localStorage.setItem(mine, old);
      localStorage.removeItem(name);
    } catch (e) { /* storage full or blocked: leave the old copy alone */ }
  }
}

/** Is there a workout on this phone that hasn't been finished? */
export function hasDraft(userId) {
  const d = readLocal("ff-draft", userId, null);
  return !!(d && Array.isArray(d.exercises) && d.exercises.length);
}

/** The name someone types to sign in. It comes from the account, not from the public username. */
export function signInName(user) {
  return String((user && user.email) || "").split("@")[0];
}

/** What to say before signing out, or null when there's nothing to warn about. */
export function signOutNotice({ draft, workouts, unsent, login, handle }) {
  const lines = [];
  if (draft) lines.push("Your workout in progress stays on this phone until you sign back in.");
  if (workouts) lines.push((workouts === 1 ? "1 finished workout hasn't" : workouts + " finished workouts haven't") + " synced yet. Sign back in on this phone to finish.");
  if (unsent === 1) lines.push("1 Timer session hasn't synced yet. It will sync when you sign back in on this phone.");
  if (unsent > 1) lines.push(unsent + " Timer sessions haven't synced yet. They will sync when you sign back in on this phone.");
  if (login && handle && login !== handle) lines.push("You sign in with @" + login + ", not @" + handle + ".");
  return lines.length ? lines.join(" ") : null;
}
