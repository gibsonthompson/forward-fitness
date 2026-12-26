// Between the settings stored in the database and the profile the app uses.
import { restSecondsFrom } from "./rest";

export const DEFAULT_WEIGHT = 180;
const EXTRA = ["goals", "level", "equipment", "liftDays", "runDays", "sex", "age", "heightIn", "carbTarget", "fatTarget", "onboardedAt", "autoPost", "aiFoodOk"];
const SHARE = { duration: true, location: false, volume: true, topSets: true, weights: true };
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === "string" ? v : "");

export const EMPTY_PROFILE = { weight: DEFAULT_WEIGHT, proteinTarget: null, calorieTarget: null, restSeconds: 120, username: "", avatar: "", shareConfig: SHARE, customExercises: [], customRecipes: [], activeSplits: [], weekSchedule: [] };

export function profileFrom(row) {
  if (!row) return EMPTY_PROFILE;
  const s = row.settings || {}, extra = {};
  EXTRA.forEach((k) => { if (s[k] !== undefined) extra[k] = s[k]; });
  return Object.assign(extra, {
    id: row.id,
    weight: Number(s.weight) || Number(row.weight) || DEFAULT_WEIGHT,
    proteinTarget: s.proteinTarget != null ? Number(s.proteinTarget) : null,
    calorieTarget: s.calorieTarget != null ? Number(s.calorieTarget) : null,
    restSeconds: restSecondsFrom(s.restSeconds),
    username: text(s.username), avatar: text(s.avatar),
    shareConfig: s.shareConfig && typeof s.shareConfig === "object" ? s.shareConfig : SHARE,
    customExercises: list(s.customExercises), customRecipes: list(s.customRecipes), activeSplits: list(s.activeSplits), weekSchedule: list(s.weekSchedule),
  });
}

/** What to save: only what's different from the last copy the database had, so another device's changes stay. */
export function settingsPatch(stored, next) {
  const patch = {};
  for (const k of EXTRA.concat(Object.keys(EMPTY_PROFILE))) {
    if (next[k] === undefined) continue;
    if (!stored || !stored.id || JSON.stringify(stored[k]) !== JSON.stringify(next[k])) patch[k] = next[k];
  }
  return patch;
}

/** What changed between two copies of the profile. */
export function changedKeys(before, after) {
  const out = {};
  for (const k of Object.keys(after)) if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out[k] = after[k];
  return out;
}
