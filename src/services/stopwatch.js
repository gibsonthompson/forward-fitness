// Stopwatch history in Supabase, with a local queue so a session is never lost offline.
import { supabase } from "../supabaseClient";

const PENDING = "ff-stopwatch-pending";

function readPending() {
  try { return JSON.parse(localStorage.getItem(PENDING) || "[]"); } catch (e) { return []; }
}
function writePending(list) {
  try { localStorage.setItem(PENDING, JSON.stringify(list)); } catch (e) { /* storage full or blocked */ }
}

export function pendingSessions() { return readPending(); }

export async function loadSessions() {
  const res = await supabase.from("iron_stopwatch_sessions").select("*").order("started_at", { ascending: false }).limit(200);
  if (res.error) throw res.error;
  return res.data || [];
}

// Saves one session. If the network or database fails, it waits in the local queue.
export async function saveSession(session) {
  const row = { title: session.title || null, started_at: session.started_at, total_ms: Math.round(session.total_ms), laps: session.laps || [] };
  const res = await supabase.from("iron_stopwatch_sessions").insert(row).select().single();
  if (res.error) {
    writePending(readPending().concat([Object.assign({ localId: "local-" + Date.now() }, row)]));
    return { queued: true };
  }
  return { row: res.data };
}

// Sends anything saved while offline. Returns the rows that made it.
export async function flushPending() {
  const list = readPending();
  if (!list.length) return [];
  const sent = [];
  const keep = [];
  for (const p of list) {
    const row = { title: p.title, started_at: p.started_at, total_ms: p.total_ms, laps: p.laps };
    const res = await supabase.from("iron_stopwatch_sessions").insert(row).select().single();
    if (res.error) keep.push(p); else sent.push(res.data);
  }
  writePending(keep);
  return sent;
}

export async function deleteSession(id) {
  if (String(id).startsWith("local-")) {
    writePending(readPending().filter((p) => p.localId !== id));
    return;
  }
  const res = await supabase.from("iron_stopwatch_sessions").delete().eq("id", id);
  if (res.error) throw res.error;
}

export async function renameSession(id, title) {
  const res = await supabase.from("iron_stopwatch_sessions").update({ title: title || null }).eq("id", id);
  if (res.error) throw res.error;
}
