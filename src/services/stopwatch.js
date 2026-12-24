// Stopwatch history in Supabase, with a local queue so a session is never lost offline.
// The queue belongs to one account, so it can never upload to someone else's history.
import { supabase } from "../supabaseClient";
import { readLocal, writeLocal } from "../lib/localData";

const PENDING = "ff-stopwatch-pending";

function writePending(userId, list) { writeLocal(PENDING, userId, list); }

export function pendingSessions(userId) {
  const list = readLocal(PENDING, userId, []);
  return Array.isArray(list) ? list : [];
}

export async function loadSessions() {
  const res = await supabase.from("iron_stopwatch_sessions").select("*").order("started_at", { ascending: false }).limit(200);
  if (res.error) throw res.error;
  return res.data || [];
}

// Saves one session. If the network or database fails, it waits in the local queue.
export async function saveSession(userId, session) {
  const row = { title: session.title || null, started_at: session.started_at, total_ms: Math.round(session.total_ms), laps: session.laps || [] };
  const res = await supabase.from("iron_stopwatch_sessions").insert(row).select().single();
  if (res.error) {
    writePending(userId, pendingSessions(userId).concat([Object.assign({ localId: "local-" + Date.now() }, row)]));
    return { queued: true };
  }
  return { row: res.data };
}

// Sends anything saved while offline. Returns the rows that made it.
export async function flushPending(userId) {
  const list = pendingSessions(userId);
  if (!list.length) return [];
  const sent = [];
  for (const p of list) {
    const row = { title: p.title, started_at: p.started_at, total_ms: p.total_ms, laps: p.laps };
    const res = await supabase.from("iron_stopwatch_sessions").insert(row).select().single();
    if (res.error) continue;
    sent.push(res.data);
    // Read again: another session may have been saved while this one was sending.
    writePending(userId, pendingSessions(userId).filter((x) => x.localId !== p.localId));
  }
  return sent;
}

export async function deleteSession(userId, id) {
  if (String(id).startsWith("local-")) {
    writePending(userId, pendingSessions(userId).filter((p) => p.localId !== id));
    return;
  }
  const res = await supabase.from("iron_stopwatch_sessions").delete().eq("id", id);
  if (res.error) throw res.error;
}

export async function renameSession(id, title) {
  const res = await supabase.from("iron_stopwatch_sessions").update({ title: title || null }).eq("id", id);
  if (res.error) throw res.error;
}
