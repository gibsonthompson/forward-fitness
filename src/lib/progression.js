// Double progression, the app's "what to do next" engine.
//
// Research basis:
// - Work inside a rep range and take sets close to failure (about 1 to 3 reps in reserve).
//   Hypertrophy improves as sets end closer to failure (Robinson et al. 2024, Sports Med),
//   and 1 to 2 reps short gives similar growth to failure (Refalo et al. 2024, J Sports Sci).
// - Growth is similar across roughly 6 to 30 reps when effort is high (Schoenfeld et al. 2021;
//   Lopez et al. 2021), so the range is a tool for picking load, not a magic zone.
// - Progress by adding reps at a weight until every work set reaches the top of the range,
//   then add the smallest practical weight jump and build the reps back up.

function num(x) { const n = Number(x); return Number.isFinite(n) ? n : 0; }

export function workSetsOf(sets) {
  return (sets || []).filter((s) => !s.warmup && num(s.weight) > 0 && num(s.reps) > 0);
}

// Recent sessions of one exercise, newest first, with their work sets.
export function recentSessions(workouts, exId, limit) {
  const out = [];
  for (let i = (workouts || []).length - 1; i >= 0 && out.length < (limit || 4); i--) {
    const list = workouts[i].exercises || [];
    for (let j = 0; j < list.length; j++) {
      if (list[j].exerciseId !== exId) continue;
      const work = workSetsOf(list[j].sets);
      if (work.length) out.push({ date: workouts[i].date, work });
      break;
    }
  }
  return out;
}

function roundTo(w, step) { return Math.round(w / step) * step; }

// Smallest sensible jump: 10 lb for heavy lower-body work, 5 lb for most lifts,
// 2.5 lb for very light weights where 5 lb is a big percentage.
export function weightStep(ex, weight) {
  const lower = ex && ex.area === "lower";
  if (lower && weight >= 100) return 10;
  if (weight < 25) return 2.5;
  return 5;
}

function topOf(work) {
  const top = Math.max.apply(null, work.map((s) => num(s.weight)));
  const atTop = work.filter((s) => num(s.weight) === top).map((s) => num(s.reps));
  return { top, atTop, best: Math.max.apply(null, atTop), worst: Math.min.apply(null, atTop) };
}

// Plan for today's session of one exercise.
// kind: "first" | "add-weight" | "add-reps" | "stalled" | "lighten"
export function recommend(ex, workouts, target) {
  const t = target || { sets: 3, repLow: 8, repHigh: 12 };
  const sessions = recentSessions(workouts, ex && ex.id, 4);
  if (!sessions.length) return { kind: "first", target: t };

  const last = sessions[0];
  const L = topOf(last.work);
  const step = weightStep(ex, L.top);
  const fullSets = L.atTop.length >= Math.min(t.sets, last.work.length);

  // Every work set at the top weight reached the top of the range: add weight.
  if (fullSets && L.worst >= t.repHigh) {
    const weight = L.top + step;
    return { kind: "add-weight", target: t, weight, repGoal: t.repLow, last: L, lastDate: last.date, step,
      headline: "Add " + step + " lbs: " + weight + " lbs for " + t.repLow + "+ reps",
      detail: "You hit " + t.repHigh + "+ reps on every set last time. Build back up from " + t.repLow + "." };
  }

  // Well under the range: the weight is too heavy to train in range.
  if (L.best < t.repLow - 1) {
    const weight = Math.max(step, Math.floor((L.top * 0.9) / step) * step);
    return { kind: "lighten", target: t, weight, repGoal: t.repLow, last: L, lastDate: last.date, step,
      headline: "Drop to " + weight + " lbs for " + t.repLow + "+ reps",
      detail: "Last time your best was " + L.best + " at " + L.top + " lbs, below your " + t.repLow + "–" + t.repHigh + " range." };
  }

  // Same top weight for three sessions with no rep gain: flag the stall.
  if (sessions.length >= 3) {
    const a = topOf(sessions[0].work), c = topOf(sessions[2].work);
    const b = topOf(sessions[1].work);
    if (a.top === b.top && b.top === c.top && a.best <= c.best) {
      const reset = Math.max(step, Math.floor((L.top * 0.9) / step) * step);
      return { kind: "stalled", target: t, weight: L.top, repGoal: Math.min(t.repHigh, L.best + 1), beat: L.best, reset, last: L, lastDate: last.date, step,
        headline: "Beat " + L.best + ": " + (L.best + 1) + " reps at " + L.top + " lbs",
        detail: "Stuck for 3 sessions. Push the first set to 1 rep short of failure. If it won't move, drop to " + reset + " lbs and build back up." };
    }
  }

  // Top of the range on some sets but not all: bring the rest up.
  if (L.best >= t.repHigh) {
    return { kind: "add-reps", target: t, weight: L.top, repGoal: t.repHigh, beat: L.worst, last: L, lastDate: last.date, step,
      headline: "Get " + t.repHigh + " on every set at " + L.top + " lbs",
      detail: "Your best set already hit " + L.best + ". Bring the others up to " + t.repHigh + " and the weight goes up next time." };
  }

  // Default: same weight, beat last time's reps.
  const goal = Math.min(t.repHigh, L.best + 1);
  return { kind: "add-reps", target: t, weight: L.top, repGoal: goal, beat: L.best, last: L, lastDate: last.date, step,
    headline: "Beat " + L.best + ": " + goal + " reps at " + L.top + " lbs",
    detail: "Reach " + t.repHigh + " on every set and the weight goes up next time." };
}

// Starting rows for today's sets, each with the rep number to beat.
export function plannedSets(plan, lastSets, count) {
  const t = plan.target;
  const n = Math.max(1, count || t.sets);
  const warm = (lastSets || []).filter((s) => s.warmup).map((s) => ({ weight: String(s.weight || ""), reps: String(s.reps || ""), warmup: true, planned: true, done: false, note: "" }));
  const lastWork = workSetsOf(lastSets);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const prev = lastWork[i] || lastWork[lastWork.length - 1] || null;
    let weight = plan.weight != null ? plan.weight : prev ? num(prev.weight) : "";
    let goal = plan.repGoal || t.repLow;
    let beat = null;
    if (plan.kind === "add-reps" || plan.kind === "stalled") {
      // Keep each set's own weight from last time when it was at the top weight.
      if (prev && num(prev.weight) === plan.weight) { beat = num(prev.reps); goal = Math.min(t.repHigh, beat + 1); }
    }
    rows.push({ weight: weight === "" ? "" : String(weight), reps: "", warmup: false, done: false, note: "", goal, beat });
  }
  return warm.concat(rows);
}
