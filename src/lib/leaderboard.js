// Weekly leaderboards and comparing lifts with a friend. The numbers come from iron_leaderboard()
// and iron_friend_stats() in supabase/migrations/20261229_iron_friend_profiles.sql.
import { dayStr, shiftDate } from "./dates";

const KM_PER_MI = 1.609344;
export const BOARDS = [
  { id: "workouts", label: "Workouts" },
  { id: "distance", label: "Distance" },
  { id: "weeks", label: "Weeks" },
];

/** Monday of the week `back` weeks ago. */
export function mondayStr(back = 0, now = new Date()) {
  return shiftDate(dayStr(now), -((now.getDay() + 6) % 7) - back * 7);
}

const plural = (n, one) => n + " " + one + (n === 1 ? "" : "s");
export function distText(m, units) {
  const v = m / 1000 / (units === "mi" ? KM_PER_MI : 1);
  return (v >= 100 ? Math.round(v).toLocaleString("en") : v.toFixed(1).replace(/\.0$/, "")) + " " + units;
}

const SCORE = {
  workouts: (r) => r.lifts + r.runs,
  distance: (r) => Number(r.metres),
  weeks: (r) => r.weeks,
};

/**
 * Ranked rows: { person, score, text, sub, place, me }. The same score shares a place. People with
 * nothing yet come last with no place. people is { userId: { username, avatar } }.
 */
export function rank(rows, board, people, meId, units) {
  const list = (rows || []).filter((r) => people[r.user_id]).map((r) => {
    const n = SCORE[board](r);
    const parts = [r.lifts && plural(r.lifts, "lift"), r.runs && plural(r.runs, "run")].filter(Boolean);
    // Compare what's shown, so two people who both read "5 mi" aren't put in different places.
    const text = board === "distance" ? distText(n, units) : String(n);
    return {
      person: people[r.user_id], me: r.user_id === meId, text,
      score: board === "distance" ? parseFloat(text.replace(/,/g, "")) : n,
      sub: board === "workouts" ? parts.join(", ") : board === "distance" ? (r.runs ? plural(r.runs, "run day") : "") : n === 1 ? "week in a row" : n ? "weeks in a row" : "",
    };
  });
  list.sort((a, b) => b.score - a.score || (b.me ? 1 : 0) - (a.me ? 1 : 0) || a.person.username.localeCompare(b.person.username));
  let place = 0;
  return list.map((r, i) => {
    if (r.score > 0 && (i === 0 || r.score !== list[i - 1].score)) place = i + 1;
    return Object.assign({}, r, { place: r.score > 0 ? place : null });
  });
}

/** The short version: the top three, and you if you're further down. */
export function topThree(ranked) {
  const top = ranked.slice(0, 3);
  const me = ranked.find((r) => r.me);
  return me && !top.includes(me) ? top.slice(0, 2).concat([me]) : top;
}

/** Who won, or null when nobody trained. Everyone tied for first is named. */
export function winners(ranked) {
  const w = ranked.filter((r) => r.place === 1);
  if (!w.length) return null;
  const names = w.map((r) => (r.me ? "You" : "@" + r.person.username));
  return { text: names.length > 2 ? names.length + " tied" : names.join(" and "), score: w[0].text };
}

/** Lifts you've both done, the ones you do most first. nameOf turns an id into a name, or null for their own exercises. */
export function sharedLifts(mine, theirs, nameOf) {
  const name = (l) => nameOf(l.id) || l.name || null;
  const byName = {};
  for (const l of theirs || []) { const n = name(l); if (n) byName[n.toLowerCase()] = l; }
  return (mine || []).map((l) => { const n = name(l); const t = n && byName[n.toLowerCase()]; return t ? { name: n, me: l, them: t } : null; }).filter(Boolean);
}

/** 12 weeks of days, oldest week first: { date, lift, run, future }. */
export function calendar(days, monday, today) {
  const by = {};
  for (const d of days || []) (by[d.date] = by[d.date] || {})[d.kind] = true;
  return Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(monday, (w - 11) * 7 + i), k = by[date] || {};
    return { date, lift: !!k.lift, run: !!k.run, future: date > today };
  }));
}

/**
 * A friend's workout as one of your own. Exercises they made up are matched to yours by name, or added.
 * Returns { split: { name, exercises, targets }, added: [new custom exercises] }.
 */
export function planFromPost({ plan, title, from, exercises, names, target, group, area, stamp }) {
  const added = [], ids = [], targets = {};
  for (const x of plan) {
    let ex = x.name ? null : exercises.find((e) => e.id === x.id);
    if (!ex && x.name) {
      const same = (e) => e.name.toLowerCase() === x.name.toLowerCase();
      ex = exercises.find(same) || added.find(same);
      if (!ex) {
        const g = group(x.name, x.group);
        ex = { id: "custom-ex-" + stamp + "-" + added.length, name: x.name, group: g, area: area(g), custom: true };
        added.push(ex);
      }
    }
    if (!ex || ids.includes(ex.id)) continue;
    ids.push(ex.id);
    const t = target(ex);
    targets[ex.id] = { sets: Math.min(10, Math.max(1, Number(x.sets) || t.sets)), repLow: t.repLow, repHigh: t.repHigh };
  }
  const base = String(title || "Workout").slice(0, 40);
  const taken = (n) => names.some((y) => y.toLowerCase() === n.toLowerCase());
  let name = base;
  if (taken(name)) name = base + " From @" + from;
  for (let i = 2; taken(name); i++) name = base + " From @" + from + " " + i;
  return { split: { name, exercises: ids, targets }, added };
}
