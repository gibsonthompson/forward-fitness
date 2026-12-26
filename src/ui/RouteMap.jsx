// A run's route on a street map. The plain line drawing is always there underneath, so a run with no
// signal, or a map service that's down, still shows the route. Streets come from openfreemap.org.
import { useState, useEffect, useRef, useMemo } from "react";
import { routePath } from "../lib/runTracker";

const STREETS = "https://tiles.openfreemap.org/styles/liberty"; // light on purpose: a dark map is hard to read in the sun
const RETRY_MS = 20000;
let library = null;
/**
 * The map code is large, so it only loads the first time a map is shown. The worker must stay "?url", which
 * copies it untouched: when Vite rebuilds it ("?worker"), it breaks in Safari and the iPhone app, not in Chrome.
 */
function loadLibrary() {
  if (!library) {
    library = Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"), import("maplibre-gl/dist/maplibre-gl.css")])
      .then(([m, worker]) => { m.setWorkerUrl(worker.default); return m; })
      .catch((e) => { library = null; throw e; });
  }
  return library;
}

const feature = (type, coordinates) => ({ type: "Feature", properties: {}, geometry: { type, coordinates } });
const spot = (p) => (p ? feature("Point", [p.lon, p.lat]) : { type: "FeatureCollection", features: [] });
/** One line for each stretch, so nothing is drawn across a pause. */
function lines(points) {
  const out = [];
  points.forEach((p, i) => { if (!i || p.brk) out.push([]); out[out.length - 1].push([p.lon, p.lat]); });
  return feature("MultiLineString", out.filter((l) => l.length > 1));
}
function bounds(points) {
  const lon = points.map((p) => p.lon), lat = points.map((p) => p.lat);
  return [[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]];
}

/**
 * points: [{ lat, lon, brk? }]. here: the latest position, for a run in progress.
 * dark: the backdrop until the streets load. live: follow the runner. guide: a planned route to follow, in blue. pad: px hidden at the bottom. still: no dragging, for maps inside a page that scrolls.
 */
export default function RouteMap(props) {
  const { points, here, live, still, dark, empty, guide } = props;
  const box = useRef(null), map = useRef(null), following = useRef(true);
  const [ready, setReady] = useState(false);
  const [moved, setMoved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const last = here || (points && points[points.length - 1]) || null;
  const latest = useRef({}); latest.current = { points, last, guide };
  const running = !!(points && points.length);
  const canStart = !!last;

  useEffect(() => {
    if (!canStart) return;
    let gone = false, m = null, retry = null;
    const again = () => { clearTimeout(retry); retry = setTimeout(() => setAttempt((a) => a + 1), RETRY_MS); };
    loadLibrary().then((lib) => {
      if (gone) return;
      const now = latest.current;
      m = new lib.Map(Object.assign({
        container: box.current, style: STREETS, interactive: !still, attributionControl: { compact: true },
        dragRotate: false, pitchWithRotate: false, touchPitch: false, maxZoom: 18,
      }, live && !(now.guide && !(now.points && now.points.length)) ? { center: [now.last.lon, now.last.lat], zoom: 15.5 } : live ? { bounds: bounds(now.guide.concat([now.last])), fitBoundsOptions: { padding: 44, maxZoom: 16 } } : { bounds: bounds(now.points), fitBoundsOptions: { padding: 36, maxZoom: 16 } }));
      if (m.touchZoomRotate) m.touchZoomRotate.disableRotation();
      let loaded = false;
      m.on("error", () => { if (!loaded) again(); }); // a missing tile later on is fine
      m.on("dragstart", () => { following.current = false; setMoved(true); });
      m.on("load", () => {
        if (gone) return;
        loaded = true; clearTimeout(retry);
        const cur = latest.current;
        const round = { "line-cap": "round", "line-join": "round" };
        m.addSource("guide", { type: "geojson", data: lines(cur.guide || []) });
        m.addLayer({ id: "guide-edge", type: "line", source: "guide", layout: round, paint: { "line-color": "#ffffff", "line-width": 9 } });
        m.addLayer({ id: "guide", type: "line", source: "guide", layout: round, paint: { "line-color": "#1a73e8", "line-width": 5 } });
        m.addSource("route", { type: "geojson", data: lines(cur.points || []) });
        m.addSource("start", { type: "geojson", data: spot(cur.points && cur.points[0]) });
        m.addSource("end", { type: "geojson", data: spot(cur.last) });
        m.addLayer({ id: "route-edge", type: "line", source: "route", layout: round, paint: { "line-color": "#ffffff", "line-width": 9 } });
        m.addLayer({ id: "route", type: "line", source: "route", layout: round, paint: { "line-color": "#f97316", "line-width": 5 } });
        m.addLayer({ id: "start", type: "circle", source: "start", paint: { "circle-radius": 5.5, "circle-color": "#22c55e", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
        m.addLayer({ id: "end", type: "circle", source: "end", paint: { "circle-radius": 7, "circle-color": live ? "#fff" : "#f97316", "circle-stroke-color": live ? "#f97316" : "#fff", "circle-stroke-width": live ? 4 : 2.5 } });
        const credit = box.current && box.current.querySelector(".maplibregl-compact-show");
        if (credit) { credit.classList.remove("maplibregl-compact-show"); credit.removeAttribute("open"); }
        const corner = box.current && box.current.querySelector(".maplibregl-ctrl-bottom-right");
        if (corner && props.pad) corner.style.bottom = props.pad + "px"; // clear of the panel on top
        map.current = m; setReady(true);
      });
    }).catch(() => { if (!gone) again(); });
    return () => { gone = true; clearTimeout(retry); map.current = null; setReady(false); if (m) m.remove(); };
  }, [canStart, attempt]);

  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    m.getSource("route").setData(lines(points || []));
    m.getSource("start").setData(spot(points && points[0]));
    m.getSource("end").setData(spot(last));
    if (live && last && following.current && (running || !guide)) m.easeTo(Object.assign({ center: [last.lon, last.lat], duration: 600 }, m.getZoom() < 14 ? { zoom: 15.5 } : null));
  }, [ready, points, last && last.lat, last && last.lon]);

  // Another route was picked: show all of it.
  useEffect(() => { if (ready && map.current && !live && points && points.length > 1) map.current.fitBounds(bounds(points), { padding: 36, maxZoom: 16, duration: 500 }); }, [points]);

  function center() {
    following.current = true; setMoved(false);
    if (live) map.current.easeTo({ center: [last.lon, last.lat], zoom: 15.5 });
    else map.current.fitBounds(bounds(points), { padding: 36, maxZoom: 16 });
  }

  const W = 340, H = 210;
  const r = useMemo(() => (ready ? null : routePath(running ? points : guide || points, W, H)), [points, ready, guide]);
  return (
    <div style={Object.assign({ position: "relative", overflow: "hidden", background: dark ? "#111a2c" : "#eef2f7" }, props.style)}>
      {r && (
        <svg viewBox={"0 0 " + W + " " + H} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-label="Route" style={{ position: "absolute", inset: 0 }}>
          {r.d && <path d={r.d} fill="none" stroke={running ? "#f97316" : "#1a73e8"} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />}
          {r.start && <circle cx={r.start.x} cy={r.start.y} r="5" fill="#4ade80" />}
          {r.end && <circle cx={r.end.x} cy={r.end.y} r="7" fill="#fff" stroke="#f97316" strokeWidth="4" />}
        </svg>
      )}
      <div ref={box} data-map={ready ? "ready" : "waiting"} style={{ position: "absolute", inset: 0, opacity: ready ? 1 : 0, transition: "opacity .35s", pointerEvents: still || !ready ? "none" : "auto" }} />
      {!ready && empty && !(r && r.d) && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 30px", textAlign: "center", fontSize: 14.5, color: dark ? "rgba(255,255,255,.6)" : "#6b7280", lineHeight: 1.5, textWrap: "balance" }}>{empty}</div>}
      {ready && moved && <button onClick={center} style={{ position: "absolute", top: props.centerTop || 12, right: 12, zIndex: 2, border: "none", borderRadius: 20, minHeight: 40, padding: "0 16px", fontSize: 14, fontWeight: 700, background: "#fff", color: "#1a2332", boxShadow: "0 2px 8px rgba(0,0,0,.25)" }}>Center</button>}
    </div>
  );
}
