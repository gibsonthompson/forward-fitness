// What goes to Apple Health and what comes back. No phone APIs in here: src/services/health.js has those.
import { newTrack, addPoint, finishTrack, haversine } from "./runTracker";
import { dayStr, shiftDate } from "./dates";

const KG_PER_LB = 0.45359237;
const MAX_LIFT_MS = 5 * 3600e3; // longer means it was left open, so the time says nothing
const REVIEW_DAYS = 7;

/** Calories burned on top of resting. Null without a real body weight, so nothing is made up. */
export function activeKcal({ kind, weightLb, distanceM, minutes }) {
  if (!(weightLb > 0)) return null;
  const kg = weightLb * KG_PER_LB;
  // Running costs about 1 kcal per kg per km, a little less without resting. Lifting is 3.5 METs, minus 1 for resting.
  return Math.round(kind === "run" ? kg * (distanceM / 1000) * 0.95 : kg * (minutes / 60) * 2.5);
}

/** A finished lifting workout, or null when its real time isn't known. */
export function liftForHealth({ id, name, date, startedAt, now, weightLb }) {
  if (!id || !startedAt || now - startedAt < 60e3 || now - startedAt > MAX_LIFT_MS) return null;
  if (date !== dayStr(new Date(startedAt)) && date !== dayStr(new Date(now))) return null; // logged for another day
  return { id, kind: "lift", name, start: startedAt, end: now, kcal: activeKcal({ kind: "lift", weightLb, minutes: (now - startedAt) / 60e3 }) };
}

/** A recorded run. points come from the tracker; distanceM is what was saved, after any correction. */
export function runForHealth({ id, points, startedAt, endedAt, distanceM, weightLb }) {
  if (!id || !points || points.length < 2 || !(endedAt > startedAt)) return null;
  const pauses = [], pieces = [];
  let from = points[0].t, d = 0, measured = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (b.brk) {
      if (d > 0) pieces.push([from, a.t, d]);
      if (b.t - a.t > 5000) pauses.push([a.t, b.t]);
      from = b.t; d = 0;
      continue;
    }
    const step = haversine(a, b);
    d += step; measured += step;
    if (b.t - from >= 60000) { pieces.push([from, b.t, d]); from = b.t; d = 0; }
  }
  if (d > 0) pieces.push([from, points[points.length - 1].t, d]);
  const fix = measured > 0 ? distanceM / measured : 1; // they may have corrected the distance
  return {
    id, kind: "run", start: startedAt, end: endedAt, pauses,
    pieces: pieces.map(([a, b, m]) => [a, b, Math.round(m * fix * 10) / 10]),
    points: points.map((p) => (p.alt == null ? { lat: p.lat, lon: p.lon, t: p.t } : { lat: p.lat, lon: p.lon, t: p.t, alt: p.alt })),
    kcal: activeKcal({ kind: "run", weightLb, distanceM }),
  };
}

const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 0.5 * Math.min(a1 - a0, b1 - b0);

/** Is this Health run already in the log? Runs without a start time are matched by day and distance. */
export function alreadyLogged(h, runs) {
  const date = dayStr(new Date(h.start));
  return runs.some((r) => {
    if (r.health_id) { if (r.health_id === h.id) return true; }
    if (r.started_at) {
      const s = Date.parse(r.started_at), secs = Math.max(Number(r.duration_s) || 0, Number(r.splits && r.splits.elapsed_s) || 0);
      return overlap(h.start, h.end, s, s + secs * 1000);
    }
    return r.date === date && Math.abs(Number(r.distance_m) - h.distance) <= h.distance * 0.1;
  });
}

/** The runs worth bringing in, oldest first. Two apps that recorded the same run count once, and the watch wins. */
export function newRuns(found, runs, skipped) {
  // Skipping or deleting a run also covers copies of it from other apps.
  const gone = found.filter((h) => skipped.includes(h.id));
  const good = found.filter((h) => h.distance >= 100 && h.duration >= 60 && h.duration / (h.distance / 1000) >= 150 && !gone.some((g) => overlap(h.start, h.end, g.start, g.end)) && !alreadyLogged(h, runs));
  const kept = [];
  for (const h of good.slice().sort((a, b) => (b.watch ? 1 : 0) - (a.watch ? 1 : 0))) {
    if (!kept.some((k) => overlap(h.start, h.end, k.start, k.end))) kept.push(h);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** With a plan, a recent run waits for the runner to say how it felt, because the coach acts on that. Everything else goes straight in. */
export function needsReview(h, { planStart, today }) {
  const date = dayStr(new Date(h.start));
  return !!planStart && date >= planStart && date > shiftDate(today, -REVIEW_DAYS);
}

/** A Health run in the shape a recorded run has. points can be empty, for a treadmill. */
export function fromHealth(h, points, unitM) {
  let t = newTrack(unitM, h.start);
  for (const p of points || []) t = addPoint(t, p);
  const f = t.points.length > 1 ? finishTrack(t, h.end) : null;
  // Splits only when the route covers the whole run, or they'd describe a different distance.
  const whole = f && Math.abs(f.distanceM - h.distance) <= h.distance * 0.1;
  const durationS = Math.round(h.duration);
  return {
    source: "healthkit", healthId: h.id, device: h.watch ? "Apple Watch" : String(h.source || "Apple Health").slice(0, 60), startedAt: h.start, date: dayStr(new Date(h.start)),
    distanceM: Math.round(h.distance), durationS, avgHr: h.hr > 20 && h.hr < 260 ? Math.round(h.hr) : null,
    climbM: h.climb >= 0 && h.climb < 20000 ? Math.round(h.climb) : f ? f.climbM : null,
    route: f ? f.route : null, gapS: 0,
    splits: whole ? Object.assign({}, f.splits, { elapsed_s: Math.max(durationS, Math.round((h.end - h.start) / 1000)) }) : null,
  };
}
