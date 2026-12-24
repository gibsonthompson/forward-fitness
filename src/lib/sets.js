// What counts as a set, in one place. Every stat, record and goal uses these rules.

function num(x) { const n = Number(x); return Number.isFinite(n) ? n : 0; }

/**
 * Working sets that were really done: not a warm-up, and at least one rep. Older workouts can
 * contain sets with 0 reps that were planned and never done, so this is also what keeps those out.
 */
export function workSets(sets) {
  return (sets || []).filter((s) => !s.warmup && num(s.reps) > 0);
}

/** The heaviest set, and the most reps at that weight. Null when nothing was done. */
export function bestSet(sets) {
  let best = null;
  for (const s of workSets(sets)) {
    const weight = num(s.weight), reps = num(s.reps);
    if (!best || weight > best.weight || (weight === best.weight && reps > best.reps)) best = { weight, reps };
  }
  return best;
}

/** The most recent session where this exercise was really done. workouts are oldest first. */
export function getLast(workouts, exId) {
  for (let i = (workouts || []).length - 1; i >= 0; i--) {
    for (const ex of workouts[i].exercises || []) {
      if (ex.exerciseId === exId && workSets(ex.sets).length) return { date: workouts[i].date, sets: ex.sets };
    }
  }
  return null;
}

/**
 * Tick or untick a set. Ticking a set with no reps typed fills in the goal and remembers it in
 * `filled`, so unticking can take the guess back out instead of leaving reps nobody did.
 */
export function toggleSet(s, goal) {
  const blank = s.reps === "" || s.reps == null;
  if (!s.done) return Object.assign({}, s, { done: true }, blank && goal ? { reps: String(goal), filled: String(goal) } : null);
  return Object.assign({}, s, { done: false, filled: null }, s.filled && s.filled === String(s.reps) ? { reps: "" } : null);
}

/** The next row for "+ Add Set": same weight, with the last reps as a goal, not as logged reps. */
export function nextSet(last) {
  const l = last || {};
  return { weight: l.weight == null ? "" : l.weight, reps: "", warmup: false, done: false, note: "", goal: num(l.reps) || l.goal || null };
}

/**
 * The workout as it gets saved. Leaves out sets that were never done: no reps, not ticked, no note.
 * Warm-ups copied from last time go too when the rest of the exercise was skipped. Exercises with
 * nothing left are dropped. Typed reps are always kept, ticked or not.
 * Returns { exercises, skipped }, where skipped counts the working sets left out.
 */
export function cleanExercises(exercises) {
  let skipped = 0;
  const out = [];
  for (const ex of exercises || []) {
    const didWork = workSets(ex.sets).length > 0;
    const sets = [];
    for (const s of ex.sets || []) {
      const note = s.note ? String(s.note).trim() : "";
      const untouchedWarmup = s.warmup && s.planned && !didWork;
      const keep = s.done || note || (num(s.reps) > 0 && !untouchedWarmup);
      if (!keep) { if (!s.warmup) skipped += 1; continue; }
      const row = { weight: num(s.weight), reps: num(s.reps), warmup: !!s.warmup };
      if (note) row.note = note;
      sets.push(row);
    }
    if (sets.length) out.push({ exerciseId: ex.exerciseId, sets });
  }
  return { exercises: out, skipped };
}
