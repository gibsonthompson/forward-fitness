// What the lock screen card shows for a workout in progress, and how taps on it get back into the workout.
import { toggleSet } from "./sets";

const groupOf = (ei, ex) => ei + "-" + ex.exerciseId;
const keyOf = (ei, si, id) => ei + "-" + si + "-" + id;

const left = (ex) => ex.sets.some((s) => !s.done), begunOn = (ex) => ex.sets.some((s) => s.done);
/** The exercise they're in the middle of, or the last one they did, or -1. */
function at(exercises) {
  let n = -1;
  exercises.forEach((ex, i) => { if (begunOn(ex)) n = i; });
  exercises.forEach((ex, i) => { if (begunOn(ex) && left(ex)) n = i; });
  return n;
}

/** Exercise indexes in the order they'll be done: the one they're in the middle of, then the ones after it, then any skipped. */
function order(exercises) {
  const now = at(exercises), all = exercises.map((_, i) => i).filter((i) => left(exercises[i]));
  return all.filter((i) => i >= now).concat(all.filter((i) => i < now));
}

/** nameOf(exerciseId) and goalOf(exerciseId, set) come from the screen, so the card offers the same reps. */
export function workoutCard({ owner, name, startedAt, exercises, restSeconds, restOn, nameOf, goalOf }) {
  const all = exercises.reduce((a, ex) => a.concat(ex.sets), []);
  const sets = [], begun = at(exercises), last = begun < 0 ? null : exercises[begun].sets.filter((s) => s.done).pop();
  for (const ei of order(exercises)) {
    const ex = exercises[ei];
    ex.sets.forEach((s, si) => {
      if (s.done) return;
      const work = ex.sets.filter((x) => !!x.warmup === !!s.warmup);
      const reps = Number(s.reps) || (s.warmup ? 0 : Number(goalOf(ex.exerciseId, s)) || 0), weight = Number(s.weight) || 0;
      sets.push({
        key: keyOf(ei, si, ex.exerciseId), group: groupOf(ei, ex), warmup: !!s.warmup, exercise: nameOf(ex.exerciseId),
        set: (s.warmup ? "Warm-Up " : "Set ") + (work.indexOf(s) + 1) + " of " + work.length,
        weight, reps: reps || null,
      });
    });
  }
  return { owner, name, startedAt, restSeconds, restOn: restOn !== false, sets, lastGroup: last ? groupOf(begun, exercises[begun]) : null, lastWeight: last ? Number(last.weight) || 0 : null, done: all.filter((s) => s.done).length, total: all.length };
}

/** What the alert says when the rest ends. The same words as restText in WorkoutCard.swift. */
export function restText(card) {
  const a = card && card.sets[0];
  if (!a) return "Time for your next set.";
  const load = [a.weight ? a.weight + " lb" : "", a.reps ? a.reps + (a.reps === 1 ? " rep" : " reps") : ""].filter(Boolean).join(" × ");
  const by = a.weight && a.group === card.lastGroup ? Math.round((a.weight - card.lastWeight) * 10) / 10 : 0;
  return a.exercise + (load ? ", " + load : "") + "." + (by ? (by > 0 ? " Add " : " Drop ") + Math.abs(by) + " lb." : "");
}

const withWeight = (s, w) => (w == null || w === (Number(s.weight) || 0) ? s : Object.assign({}, s, { weight: String(w) }));
/**
 * Puts what was done on the lock screen into the workout. taps are sets to tick, edits are sets still
 * to do with a new weight or rep goal: [{ key, weight?, reps? }]. A set that moved, went away or is
 * already ticked is left alone.
 */
export function applyTaps(draft, taps, edits) {
  const done = new Map(taps.map((t) => [t.key, t])), changed = new Map((edits || []).map((t) => [t.key, t]));
  let hit = 0;
  const exercises = draft.exercises.map((ex, ei) => Object.assign({}, ex, { sets: ex.sets.map((s, si) => {
    const k = keyOf(ei, si, ex.exerciseId), tap = done.get(k), edit = changed.get(k);
    if (s.done || (!tap && !edit)) return s;
    hit += 1;
    if (tap) {
      const typed = s.reps !== "" && s.reps != null;
      return toggleSet(Object.assign({}, withWeight(s, tap.weight), typed && tap.reps ? { reps: String(tap.reps) } : null), tap.reps);
    }
    // Only a goal until the set is done, or a set they never did would be saved.
    const blank = s.reps === "" || s.reps == null;
    return Object.assign({}, withWeight(s, edit.weight), edit.reps ? (blank ? { goal: edit.reps } : { reps: String(edit.reps) }) : null);
  }) }));
  return hit ? Object.assign({}, draft, { exercises }) : draft;
}
