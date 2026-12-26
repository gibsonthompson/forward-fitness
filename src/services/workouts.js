// The workout log: loads all of it, and gets finished workouts to the database however bad the signal is.
import { supabase } from "../supabaseClient";
import { readLocal, writeLocal } from "../lib/localData";
import { withEntry, withoutSent } from "../lib/workoutQueue";
import { signedIn, withTimeout } from "./signedIn";

const KEY = "ff-workouts-waiting";
const PAGE = 500;

export function waitingWorkouts(userId) {
  const list = readLocal(KEY, userId, []);
  return Array.isArray(list) ? list : [];
}
/** False when the phone's storage is full. */
export function keepWorkout(userId, entry) { return writeLocal(KEY, userId, withEntry(waitingWorkouts(userId), entry)); }

let sending = null; // one at a time
/** Send everything that's waiting. onSent(entry) runs for each one the database has. */
export function sendWorkouts(userId, onSent) {
  if (!sending) sending = send(userId, onSent).finally(() => { sending = null; });
  return sending;
}
async function send(userId, onSent) {
  if (!waitingWorkouts(userId).length) return;
  await withTimeout(signedIn(userId), 10000);
  const tried = new Set();
  for (;;) {
    // Read again each time: one may have been added or changed while the last was on its way.
    const q = waitingWorkouts(userId).find((x) => !tried.has(x.id + ":" + x.rev));
    if (!q) return;
    tried.add(q.id + ":" + q.rev);
    const table = supabase.from("iron_workouts");
    // With the same id, sending again replaces it instead of adding another.
    const { error } = await withTimeout(q.deleted ? table.delete().eq("id", q.id)
      : table.upsert({ id: q.id, user_id: userId, date: q.date, exercises: q.exercises, created_at: q.at }), 10000);
    if (error) { console.warn("workout waiting", error.code || "", error.message); continue; } // it stays, and the others still go
    writeLocal(KEY, userId, withoutSent(waitingWorkouts(userId), q));
    onSent(q);
  }
}

/** The whole log and the saved settings row. Throws when any of it can't be loaded. */
export async function loadLog(userId) {
  await withTimeout(signedIn(userId), 10000);
  const settings = supabase.from("iron_profiles").select("*").eq("user_id", userId).limit(1);
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const r = await supabase.from("iron_workouts").select("id,date,exercises,created_at").eq("user_id", userId)
      .order("date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(from, from + PAGE - 1);
    if (r.error) throw r.error;
    rows.push(...r.data);
    if (r.data.length < PAGE) break;
  }
  const s = await settings;
  if (s.error) throw s.error;
  return { workouts: rows.map((w) => ({ id: w.id, date: w.date, exercises: w.exercises, at: w.created_at })), row: s.data[0] || null };
}
