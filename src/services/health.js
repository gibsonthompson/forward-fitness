// Apple Health, in the iPhone app only (ios/App/App/HealthPlugin.swift). Connecting is a choice made on
// this phone, because Apple's permission belongs to the phone and not to the account.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { readLocal, writeLocal } from "../lib/localData";
import { newRuns, needsReview, fromHealth, liftForHealth, runForHealth } from "../lib/health";
import { loadRunning, addHealthRun, todayStr } from "./running";
import { defaultUnits } from "../lib/dates";

const Health = registerPlugin("Health");
export const HAS_HEALTH = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Health");
const KEY = "ff-health"; // { on, checkedAt, skipped: [ids], hidden }
const LOOK_BACK_MS = 30 * 86400e3;

export const healthState = (userId) => Object.assign({ on: false, checkedAt: null, skipped: [], hidden: false }, readLocal(KEY, userId, {}));
const change = (userId, patch) => writeLocal(KEY, userId, Object.assign(healthState(userId), patch));

/** Shows Apple's own screen the first time. Resolves to whether saving is allowed. */
export async function connectHealth(userId) {
  const r = await Health.ask();
  change(userId, { on: true });
  return !!r.save;
}
export const disconnectHealth = (userId) => change(userId, { on: false });
export const hideHealthOffer = (userId) => change(userId, { hidden: true });
export async function canSaveToHealth() {
  try { return !!(await Health.status()).save; } catch (e) { return false; }
}

const active = (userId) => HAS_HEALTH && healthState(userId).on;
const send = (item) => { if (item) return Health.save(item).catch((e) => console.warn("health", e)); };

/** Neither of these ever holds up saving in the app. weightLb is null when they haven't told us. */
export function saveLiftToHealth(userId, info) { if (active(userId)) send(liftForHealth(info)); }
export function saveRunToHealth(userId, info) { if (active(userId)) send(runForHealth(info)); }
export function removeFromHealth(userId, id) { if (active(userId)) Health.remove({ id }).catch((e) => console.warn("health", e)); }

/** Never bring this one in again. */
export function skipHealthRun(userId, healthId) {
  const s = healthState(userId).skipped;
  if (healthId && !s.includes(healthId)) change(userId, { skipped: s.concat([healthId]).slice(-300) });
}

let busy = null; // one check at a time, or the same run could be added twice
/** Look for new runs. Returns { added, waiting }: how many went straight in, and those that need the runner to say how they felt. */
export function checkHealth(userId) {
  if (!active(userId)) return Promise.resolve({ added: 0, waiting: [] });
  if (!busy) busy = look(userId).finally(() => { busy = null; });
  return busy;
}
async function look(userId) {
  const { runs: found } = await Health.runs({ since: Date.now() - LOOK_BACK_MS });
  const state = await loadRunning();
  const units = (state.goal && state.goal.setup && state.goal.setup.units) || defaultUnits();
  const planStart = state.plan ? (state.goal.setup && state.goal.setup.planStart) || (state.plan.phases && state.plan.phases.start) || null : null;
  const waiting = [];
  let added = 0;
  for (const h of newRuns(found, state.runs, healthState(userId).skipped)) {
    const { points } = await Health.route({ id: h.id });
    const run = fromHealth(h, points, units === "mi" ? 1609.344 : 1000);
    if (needsReview(h, { planStart, today: todayStr() })) waiting.push(run);
    else if (await addHealthRun(run)) added += 1;
  }
  change(userId, { checkedAt: Date.now() });
  return { added, waiting: waiting.reverse() };
}
