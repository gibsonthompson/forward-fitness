// Finished workouts wait here until the database has them. Pure functions, so they can be tested.
// An entry is { id, date, exercises, at, rev } or { id, deleted: true, rev }.

/** Oldest first. Two on one day stay in the order they were done. */
export function byDate(a, b) {
  return a.date.localeCompare(b.date) || String(a.at || "").localeCompare(String(b.at || ""));
}

export function withEntry(queue, entry) {
  const old = queue.find((q) => q.id === entry.id);
  return queue.filter((q) => q.id !== entry.id).concat([Object.assign({}, entry, { rev: old ? old.rev + 1 : 1 })]);
}

/** Take out what was sent, unless it changed while it was on its way. */
export function withoutSent(queue, sent) {
  return queue.filter((q) => !(q.id === sent.id && q.rev === sent.rev));
}

/** The log to show: what the database has, plus what's still waiting here. */
export function withWaiting(rows, queue) {
  const ids = new Set(queue.map((q) => q.id));
  return rows.filter((w) => !ids.has(w.id))
    .concat(queue.filter((q) => !q.deleted).map((q) => ({ id: q.id, date: q.date, exercises: q.exercises, at: q.at })))
    .sort(byDate);
}
