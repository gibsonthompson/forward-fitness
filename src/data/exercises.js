// The built-in exercise library, plus the signed-in person's own exercises.
export const EXERCISES = [
  { id: "incline-bench", name: "Incline Bench", group: "Chest", area: "upper" },
  { id: "db-bench", name: "DB Bench Press", group: "Chest", area: "upper" },
  { id: "bench", name: "Flat Bench Press", group: "Chest", area: "upper" },
  { id: "cable-fly", name: "Cable Fly", group: "Chest", area: "upper" },
  { id: "db-fly", name: "DB Fly", group: "Chest", area: "upper" },
  { id: "db-shoulder-press", name: "DB Shoulder Press", group: "Shoulders", area: "upper" },
  { id: "ohp", name: "Barbell OHP", group: "Shoulders", area: "upper" },
  { id: "lateral-raise", name: "Lateral Raise", group: "Shoulders", area: "upper" },
  { id: "lateral-cable-raise", name: "Lateral Cable Raise", group: "Shoulders", area: "upper" },
  { id: "rear-delt-fly", name: "Rear Delt Fly", group: "Shoulders", area: "upper" },
  { id: "face-pull", name: "Face Pull", group: "Shoulders", area: "upper" },
  { id: "barbell-row", name: "Barbell Row", group: "Back", area: "upper" },
  { id: "pullup", name: "Pull-Up", group: "Back", area: "upper" },
  { id: "lat-pulldown", name: "Lat Pulldown", group: "Back", area: "upper" },
  { id: "cable-row", name: "Cable Row", group: "Back", area: "upper" },
  { id: "db-row", name: "DB Row", group: "Back", area: "upper" },
  { id: "deadlift", name: "Deadlift", group: "Back", area: "lower" },
  { id: "squat", name: "Squat", group: "Quads", area: "lower" },
  { id: "leg-press", name: "Leg Press", group: "Quads", area: "lower" },
  { id: "leg-ext", name: "Leg Extension", group: "Quads", area: "lower" },
  { id: "goblet-squat", name: "Goblet Squat", group: "Quads", area: "lower" },
  { id: "db-rdl", name: "DB Romanian Deadlift", group: "Hamstrings", area: "lower" },
  { id: "rdl", name: "Romanian Deadlift", group: "Hamstrings", area: "lower" },
  { id: "leg-curl", name: "Leg Curl", group: "Hamstrings", area: "lower" },
  { id: "hip-thrust", name: "Hip Thrust", group: "Glutes", area: "lower" },
  { id: "calf-raise", name: "Calf Raise", group: "Calves", area: "lower" },
  { id: "bulgarian-split-squat", name: "Bulgarian Split Squat", group: "Quads", area: "lower" },
  { id: "box-jump", name: "Box Jump", group: "Quads", area: "lower" },
  { id: "barbell-curl", name: "Barbell Curl", group: "Biceps", area: "upper" },
  { id: "rope-curl", name: "Rope Curl", group: "Biceps", area: "upper" },
  { id: "db-curl", name: "DB Curl", group: "Biceps", area: "upper" },
  { id: "hammer-curl", name: "Hammer Curl", group: "Biceps", area: "upper" },
  { id: "tricep-bar-pushdown", name: "Tricep Bar Pushdown", group: "Triceps", area: "upper" },
  { id: "rope-pushdown", name: "Rope Pushdown", group: "Triceps", area: "upper" },
  { id: "skull-crusher", name: "Skull Crusher", group: "Triceps", area: "upper" },
  { id: "overhead-ext", name: "Overhead Extension", group: "Triceps", area: "upper" },
  { id: "crunch", name: "Cable Crunch", group: "Abs", area: "upper" },
  { id: "hanging-raise", name: "Hanging Leg Raise", group: "Abs", area: "upper" },
  { id: "shrug", name: "Barbell Shrug", group: "Traps", area: "upper" },
];

export const GROUPS = ["Chest", "Back", "Shoulders", "Quads", "Hamstrings", "Glutes", "Biceps", "Triceps", "Calves", "Abs", "Traps"];

// Custom exercises live in iron_profiles.settings and are merged in at runtime.
let CUSTOM_EXERCISES = [];
export function registerCustomExercises(list) { CUSTOM_EXERCISES = Array.isArray(list) ? list : []; }
export function allExercises() { return EXERCISES.concat(CUSTOM_EXERCISES); }
export function areaForGroup(g) { return ["Quads", "Hamstrings", "Glutes", "Calves"].includes(g) ? "lower" : "upper"; }
export function findEx(id) { return allExercises().find((e) => e.id === id); }
