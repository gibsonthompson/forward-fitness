// Lifting helpers: research-based default targets and first-time weight estimates.
//
// Rep ranges: hypertrophy is similar across a wide load range (about 6 to 30 reps) when sets
// end close to failure (Schoenfeld et al. 2021, Sports 9:32; Lopez et al. 2021, MSSE 53:1206).
// Practical defaults: heavier ranges for big barbell lifts (more load, fewer reps, less fatigue
// per set), moderate for dumbbell and machine compounds, higher for isolation work where very
// heavy loads stress joints more than muscles.

const HEAVY = ["bench", "incline-bench", "squat", "deadlift", "barbell-row", "ohp", "rdl", "hip-thrust"];
const BODYWEIGHT = ["pullup", "hanging-raise", "box-jump"];

// Load of each built-in exercise relative to the main lift of its muscle group, for similar reps.
// Used only to estimate a starting weight the first time someone does an exercise.
const LOAD_FACTOR = {
  bench: 1, "incline-bench": 0.85, "db-bench": 0.38, "cable-fly": 0.15, "db-fly": 0.17,
  ohp: 1, "db-shoulder-press": 0.4, "lateral-raise": 0.15, "lateral-cable-raise": 0.12, "rear-delt-fly": 0.13, "face-pull": 0.35,
  "barbell-row": 1, "lat-pulldown": 0.9, "cable-row": 0.9, "db-row": 0.45, deadlift: 1.6,
  squat: 1, "leg-press": 1.8, "leg-ext": 0.55, "bulgarian-split-squat": 0.3, "goblet-squat": 0.35,
  rdl: 1, "db-rdl": 0.4, "leg-curl": 0.45, "hip-thrust": 1, "calf-raise": 1,
  "barbell-curl": 1, "db-curl": 0.42, "hammer-curl": 0.45, "rope-curl": 0.8,
  "tricep-bar-pushdown": 1, "rope-pushdown": 0.85, "skull-crusher": 0.9, "overhead-ext": 0.8,
  crunch: 1, shrug: 1,
};

const ISOLATION_WORDS = /\b(fly|flye|raise|curl|extension|ext|kickback|pushdown|pulldown straight|pec deck|crossover|shrug|crunch|calf)\b/i;

function isIsolation(ex) {
  if (!ex) return false;
  if (["Biceps", "Triceps", "Calves", "Abs"].includes(ex.group)) return true;
  return ISOLATION_WORDS.test(ex.name || "");
}

// Rough relative load for an exercise the table doesn't know (custom exercises).
function guessFactor(ex) {
  const n = (ex.name || "").toLowerCase();
  let f = 1;
  if (/\b(db|dumbbell)s?\b/.test(n)) f *= 0.4;
  else if (/cable/.test(n)) f *= 0.8;
  if (isIsolation(ex) && !["Biceps", "Triceps", "Calves", "Abs", "Traps"].includes(ex.group)) f *= 0.4;
  if (/leg press/.test(n)) f = 1.8;
  return f;
}

export function loadFactor(ex) {
  if (!ex) return null;
  if (BODYWEIGHT.includes(ex.id)) return null;
  if (LOAD_FACTOR[ex.id] != null) return LOAD_FACTOR[ex.id];
  return guessFactor(ex);
}

// Suggested sets and rep range for an exercise.
export function defaultTarget(ex) {
  if (!ex) return { sets: 3, repLow: 8, repHigh: 12 };
  if (ex.id === "box-jump") return { sets: 3, repLow: 3, repHigh: 5 };
  if (HEAVY.includes(ex.id)) return { sets: 3, repLow: 6, repHigh: 10 };
  if (ex.id === "pullup") return { sets: 3, repLow: 6, repHigh: 12 };
  if (isIsolation(ex)) return { sets: 3, repLow: 10, repHigh: 15 };
  return { sets: 3, repLow: 8, repHigh: 12 };
}

export function cleanTarget(t, ex) {
  const d = defaultTarget(ex);
  if (!t) return d;
  const sets = Math.min(10, Math.max(1, Math.round(Number(t.sets) || d.sets)));
  let lo = Math.min(50, Math.max(1, Math.round(Number(t.repLow) || d.repLow)));
  let hi = Math.min(50, Math.max(1, Math.round(Number(t.repHigh) || d.repHigh)));
  if (hi < lo) { const x = lo; lo = hi; hi = x; }
  return { sets, repLow: lo, repHigh: hi };
}

export function targetLabel(t) {
  if (!t) return "";
  return t.sets + " × " + (t.repLow === t.repHigh ? t.repLow : t.repLow + "–" + t.repHigh);
}

function epley(w, r) { return w * (1 + r / 30); }

// Best estimated 1-rep max from the most recent session of an exercise (work sets only).
function recentE1rm(workouts, exId) {
  for (let i = workouts.length - 1; i >= 0; i--) {
    const list = workouts[i].exercises || [];
    for (let j = 0; j < list.length; j++) {
      if (list[j].exerciseId !== exId) continue;
      let best = 0;
      for (const s of list[j].sets || []) {
        const w = Number(s.weight), r = Number(s.reps);
        if (s.warmup || !(w > 0) || !(r > 0) || r > 30) continue;
        best = Math.max(best, epley(w, r));
      }
      if (best > 0) return best;
    }
  }
  return 0;
}

// Estimate a starting weight for an exercise this lifter has never logged, from their other
// lifts for the same muscle group. Conservative on purpose (about 2 to 3 reps in reserve).
export function estimateStartWeight(ex, workouts, allExercises) {
  const ft = loadFactor(ex);
  if (!ex || !ft) return null;
  const target = defaultTarget(ex);
  const reps = (target.repLow + target.repHigh) / 2;
  const refs = [];
  for (const other of allExercises) {
    if (other.id === ex.id || other.group !== ex.group) continue;
    const fr = loadFactor(other);
    if (!fr) continue;
    const e = recentE1rm(workouts || [], other.id);
    if (e > 0) refs.push({ name: other.name, e1rm: e * (ft / fr) });
  }
  if (!refs.length) return null;
  refs.sort((a, b) => a.e1rm - b.e1rm);
  const mid = refs[Math.floor((refs.length - 1) / 2)];
  const raw = (mid.e1rm / (1 + reps / 30)) * 0.88;
  const step = raw >= 40 ? 5 : 2.5;
  const weight = Math.floor(raw / step) * step;
  if (weight < 5) return null;
  return { weight, from: mid.name, group: ex.group };
}

// Guess a muscle group from a typed exercise name, for creating new exercises fast.
const GROUP_WORDS = [
  [/(calf|calves)/, "Calves"],
  [/(crunch|plank|ab |abs|sit.?up|leg raise|oblique)/, "Abs"],
  [/(shrug|trap)/, "Traps"],
  [/(hamstring|leg curl|lying curl|seated curl|rdl|romanian|good morning|nordic)/, "Hamstrings"],
  [/(glute|hip thrust|kickback|abduct)/, "Glutes"],
  [/(squat|leg press|leg ext|lunge|hack|quad|step.?up)/, "Quads"],
  [/(tricep|pushdown|skull|dip|overhead ext|close.?grip)/, "Triceps"],
  [/(curl|bicep|preacher|hammer)/, "Biceps"],
  [/(lateral|rear delt|face pull|shoulder|ohp|overhead press|military|arnold|upright row|delt)/, "Shoulders"],
  [/(row|pulldown|pull.?up|chin.?up|lat |lats|pullover|deadlift|back)/, "Back"],
  [/(bench|chest|fly|flye|pec|push.?up|incline|decline|press)/, "Chest"],
];
export function guessGroup(name, fallback) {
  const n = " " + String(name || "").toLowerCase() + " ";
  for (const [re, g] of GROUP_WORDS) if (re.test(n)) return g;
  return fallback;
}

const UPPER = { db: "DB", ohp: "OHP", rdl: "RDL", ez: "EZ", sl: "SL" };
export function titleCase(s) {
  return String(s || "").trim().replace(/\s+/g, " ").split(" ").map((w) => {
    const k = w.toLowerCase();
    if (UPPER[k]) return UPPER[k];
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(" ");
}
