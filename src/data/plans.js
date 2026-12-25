// Starter workouts and preset programs.
export const MY_SPLIT = [
  { id: "default-chestback", name: "Chest / Back", exercises: ["incline-bench", "db-bench", "cable-fly"] },
  { id: "default-arms", name: "Arms", exercises: ["tricep-bar-pushdown", "barbell-curl", "rope-pushdown", "rope-curl"] },
  { id: "default-shoulderslegs", name: "Shoulders / Legs", exercises: ["db-shoulder-press", "leg-ext", "lateral-cable-raise", "leg-curl", "rear-delt-fly", "calf-raise"] },
];

// Preset programs. Selecting one loads its days onto the home screen.
export const PLANS = [
  {
    id: "plan-classic", name: "3-Day Classic", days_per_week: "3 days",
    desc: "The original Forward Fitness split. Balanced, simple, beginner-friendly.",
    days: [
      { name: "Chest / Back", exercises: ["incline-bench", "db-bench", "cable-fly"] },
      { name: "Arms", exercises: ["tricep-bar-pushdown", "barbell-curl", "rope-pushdown", "rope-curl"] },
      { name: "Shoulders / Legs", exercises: ["db-shoulder-press", "leg-ext", "lateral-cable-raise", "leg-curl", "rear-delt-fly", "calf-raise"] },
    ],
  },
  {
    id: "plan-ppl", name: "Push / Pull / Legs", days_per_week: "3 or 6 days",
    desc: "Group movements by pattern. Scales from 3 to 6 days a week. The go-to for intermediate lifters.",
    days: [
      { name: "Push", exercises: ["bench", "incline-bench", "db-shoulder-press", "lateral-raise", "tricep-bar-pushdown", "rope-pushdown"] },
      { name: "Pull", exercises: ["barbell-row", "lat-pulldown", "cable-row", "rear-delt-fly", "barbell-curl", "hammer-curl"] },
      { name: "Legs", exercises: ["squat", "leg-press", "rdl", "leg-curl", "leg-ext", "calf-raise"] },
    ],
  },
  {
    id: "plan-ul", name: "Upper / Lower", days_per_week: "4 days",
    desc: "Hit each muscle twice a week across four sessions. Great strength-to-recovery balance.",
    days: [
      { name: "Upper A", exercises: ["bench", "barbell-row", "db-shoulder-press", "lat-pulldown", "barbell-curl", "tricep-bar-pushdown"] },
      { name: "Lower A", exercises: ["squat", "rdl", "leg-press", "leg-curl", "calf-raise"] },
      { name: "Upper B", exercises: ["incline-bench", "cable-row", "lateral-raise", "pullup", "hammer-curl", "rope-pushdown"] },
      { name: "Lower B", exercises: ["deadlift", "leg-press", "leg-ext", "hip-thrust", "calf-raise"] },
    ],
  },
  {
    id: "plan-fb", name: "Full Body", days_per_week: "3 days",
    desc: "Three full-body sessions a week. Maximum frequency, ideal for busy schedules.",
    days: [
      { name: "Full Body A", exercises: ["squat", "bench", "cable-row", "lateral-raise", "hammer-curl"] },
      { name: "Full Body B", exercises: ["deadlift", "ohp", "lat-pulldown", "leg-ext", "rope-pushdown"] },
      { name: "Full Body C", exercises: ["leg-press", "incline-bench", "barbell-row", "rear-delt-fly", "barbell-curl"] },
    ],
  },
  {
    id: "plan-bro", name: "Bro Split", days_per_week: "5 days",
    desc: "One muscle group per day, five days a week. High volume per session for advanced lifters.",
    days: [
      { name: "Chest", exercises: ["bench", "incline-bench", "db-bench", "cable-fly"] },
      { name: "Back", exercises: ["barbell-row", "lat-pulldown", "cable-row", "db-row"] },
      { name: "Shoulders", exercises: ["db-shoulder-press", "lateral-raise", "rear-delt-fly", "face-pull"] },
      { name: "Arms", exercises: ["barbell-curl", "hammer-curl", "tricep-bar-pushdown", "rope-pushdown"] },
      { name: "Legs", exercises: ["squat", "leg-press", "rdl", "leg-curl", "calf-raise"] },
    ],
  },
  {
    id: "plan-arnold", name: "Arnold Split", days_per_week: "6 days",
    desc: "Chest/back, shoulders/arms, and legs, each twice a week. High frequency and volume.",
    days: [
      { name: "Chest & Back", exercises: ["bench", "incline-bench", "barbell-row", "lat-pulldown", "cable-fly"] },
      { name: "Shoulders & Arms", exercises: ["db-shoulder-press", "lateral-raise", "barbell-curl", "tricep-bar-pushdown", "hammer-curl", "rope-pushdown"] },
      { name: "Legs", exercises: ["squat", "leg-press", "rdl", "leg-curl", "calf-raise"] },
    ],
  },
];

let SPLIT_SEQ = 0;
export function newSplitId() { SPLIT_SEQ += 1; return "split-" + Date.now() + "-" + SPLIT_SEQ; }
export function withSplitIds(splits) { return (splits || []).map((s) => ({ id: s.id || newSplitId(), name: s.name, exercises: s.exercises || [], targets: s.targets || {} })); }
