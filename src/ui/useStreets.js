// Lines a run up with the streets around it, for drawing. Falls back to the measured points with no signal.
import { useState, useEffect, useRef } from "react";
import { roadIndex, roadMatcher, streetAt } from "../lib/roads";
import { loadTile, tilesFor, MAX_TILES } from "../services/roads";

const RETRY_MS = 20000;
const NONE = { line: null, spot: null, street: null };

/**
 * points: the run so far, or a saved one. here: the newest fix, for a run in progress.
 * Returns { line: points to draw or null, spot: where the runner is or null, street: its name or null }.
 */
export default function useStreets(points, here, on) {
  const [out, setOut] = useState(NONE);
  const [tick, setTick] = useState(0);
  const work = useRef(null); // { first, index, match, have }
  const seen = useRef({ name: null, times: 0 });
  const count = points ? points.length : 0;

  useEffect(() => {
    if (!on || (!count && !here)) { setOut(NONE); return; }
    let gone = false, retry = null;
    const first = count ? points[0] : null;
    let w = work.current;
    // A different run. The first fix of a new one keeps the streets that are already loaded.
    if (!w || w.first !== first || w.match.count > count) {
      const index = w && !w.first ? w.index : roadIndex(first || here);
      w = work.current = { first, index, have: w && !w.first ? w.have : new Set(), match: roadMatcher(index) };
    }
    const todo = count ? points.slice(w.match.count) : [];
    const need = tilesFor(here ? todo.concat([here]) : todo).filter((k) => !w.have.has(k));
    if (need.length > MAX_TILES) { setOut(NONE); return; } // hours of running. The measured line is fine
    Promise.allSettled(need.map(loadTile)).then((all) => {
      if (work.current !== w) return;
      all.forEach((r, i) => {
        if (r.status !== "fulfilled" || w.have.has(need[i])) return;
        w.have.add(need[i]); w.index.addRoads(r.value.roads); w.index.addNames(r.value.names);
      });
      if (gone) return;
      const ready = (p) => tilesFor([p]).every((k) => w.have.has(k));
      while (w.match.count < count && ready(points[w.match.count])) w.match.add(points[w.match.count]);
      const done = w.match.count === count;
      if (all.some((r) => r.status !== "fulfilled")) retry = setTimeout(() => setTick((t) => t + 1), RETRY_MS);
      const now = !here || !ready(here) ? null : count ? (done ? w.match.here(here) : null) : { street: streetAt(w.index, here) };
      // A new name has to hold for two fixes, so crossing a street doesn't flash it.
      const s = seen.current, name = now ? now.street : null;
      if (name === s.next) s.times += 1; else { s.next = name; s.times = 1; }
      if (s.times >= 2 || !s.name) s.name = name;
      setOut({ line: count && w.match.count ? w.match.line().concat(points.slice(w.match.count)) : null, spot: now && now.lat != null ? now : null, street: s.name });
    });
    return () => { gone = true; clearTimeout(retry); };
  }, [on, points, here && here.lat, here && here.lon, tick]);
  return out;
}
