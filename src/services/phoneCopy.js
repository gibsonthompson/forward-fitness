// A copy of someone's training on this phone, so the app opens with no connection.
// It's only ever a copy. IndexedDB, because a long history doesn't fit beside the workout in progress.
let opening = null;
function db() {
  if (!opening) opening = new Promise((yes, no) => {
    const r = indexedDB.open("forwardfit", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("copies");
    r.onsuccess = () => { r.result.onclose = () => { opening = null; }; yes(r.result); };
    r.onerror = () => no(r.error);
  }).catch((e) => { opening = null; throw e; });
  return opening;
}
async function run(mode, fn) {
  const d = await db();
  return new Promise((yes, no) => {
    const t = d.transaction("copies", mode), r = fn(t.objectStore("copies"));
    t.oncomplete = () => yes(r.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
const keyFor = (name, userId) => name + ":" + userId;

export async function saveCopy(name, userId, value) {
  try { await run("readwrite", (s) => s.put(value, keyFor(name, userId))); } catch (e) { console.warn("copy", e && e.name); }
}
/** Null when there isn't one, or this browser doesn't allow it. */
export async function readCopy(name, userId) {
  try { return (await run("readonly", (s) => s.get(keyFor(name, userId)))) || null; } catch (e) { return null; }
}
/** Signing out leaves nothing readable behind. */
export async function forgetCopies(userId) {
  try { await run("readwrite", (s) => { s.delete(keyFor("log", userId)); return s.delete(keyFor("running", userId)); }); } catch (e) { /* nothing kept */ }
}
