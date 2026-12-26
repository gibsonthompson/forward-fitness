// What the lock screen card shows for a workout in progress, and how taps on it get back into the workout.
import { toggleSet } from "./sets";

const keyOf = (ei, si, id) => ei + "-" + si + "-" + id;

/** Exercise indexes in the order they'll be done: the one they're in the middle of, then the ones after it, then any skipped. */
function order(exercises) {
  const left = (ex) => ex.sets.some((s) => !s.done), begun = (ex) => ex.sets.some((s) => s.done);
  let at = -1;
  exercises.forEach((ex, i) => { if (begun(ex)) at = i; });
  exercises.forEach((ex, i) => { if (begun(ex) && left(ex)) at = i; });
  const all = exercises.map((_, i) => i).filter((i) => left(exercises[i]));
  return all.filter((i) => i >= at).concat(all.filter((i) => i < at));
}

/** nameOf(exerciseId) and goalOf(exerciseId, set) come from the screen, so the card offers the same reps. */
export function workoutCard({ owner, name, startedAt, exercises, restSeconds, nameOf, goalOf }) {
  const all = exercises.reduce((a, ex) => a.concat(ex.sets), []);
  const sets = [];
  for (const ei of order(exercises)) {
    const ex = exercises[ei];
    ex.sets.forEach((s, si) => {
      if (s.done) return;
      const work = ex.sets.filter((x) => !!x.warmup === !!s.warmup);
      const reps = Number(s.reps) || (s.warmup ? 0 : Number(goalOf(ex.exerciseId, s)) || 0), weight = Number(s.weight) || 0;
      sets.push({
        key: keyOf(ei, si, ex.exerciseId), exercise: nameOf(ex.exerciseId),
        set: (s.warmup ? "Warm-Up " : "Set ") + (work.indexOf(s) + 1) + " of " + work.length,
        detail: weight && reps ? weight + " lbs × " + reps : weight ? weight + " lbs" : reps ? reps + (reps === 1 ? " rep" : " reps") : "",
        reps: reps || null,
      });
    });
  }
  return { owner, name, startedAt, restSeconds, sets, done: all.filter((s) => s.done).length, total: all.length };
}

/** Ticks the sets that were tapped, as if on the screen, with the reps the card showed. taps: [{ key, reps? }]. A set that moved, went away or is already ticked is left alone. */
export function applyTaps(draft, taps) {
  const by = new Map(taps.map((t) => [t.key, t]));
  let hit = 0;
  const exercises = draft.exercises.map((ex, ei) => Object.assign({}, ex, { sets: ex.sets.map((s, si) => {
    const tap = by.get(keyOf(ei, si, ex.exerciseId));
    if (s.done || !tap) return s;
    hit += 1;
    return toggleSet(s, tap.reps);
  }) }));
  return hit ? Object.assign({}, draft, { exercises }) : draft;
}
