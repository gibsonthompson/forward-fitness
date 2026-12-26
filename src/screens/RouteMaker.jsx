// Make a Route: say what you want, pick one of up to three real routes, then run it.
import { useState, useMemo } from "react";
import RouteMap from "../ui/RouteMap";
import RouteThumb from "../ui/RouteThumb";
import { fieldStyle, labelStyle, primaryBtn, BORDER } from "../ui/theme";
import { ACCENT, INK, MUTED, FAINT, body, ghostBtn, Choice, Grid, NumField, Sheet } from "../ui/form";
import { decodePolyline } from "../lib/shareWidget";
import { describeRoute } from "../lib/routeGuide";
import { KM_PER_MI } from "../lib/running";
import { whereAmI, askForRoutes, savedRoutes, saveRoute, forgetRoute } from "../services/routes";

const ORANGE_BTN = Object.assign({}, primaryBtn, { background: "linear-gradient(180deg,#fb8b3c,#ea580c)", boxShadow: "0 2px 6px rgba(234,88,12,.25), 0 8px 20px rgba(234,88,12,.18)" });
const far = (m, u) => (m / 1000 / (u === "mi" ? KM_PER_MI : 1)).toFixed(1) + " " + u;

export default function RouteMaker(props) {
  const { userId, units, planned } = props;
  const [distance, setDistance] = useState(() => (planned ? (planned / 1000 / (units === "mi" ? KM_PER_MI : 1)).toFixed(1).replace(/\.0$/, "") : units === "mi" ? "3" : "5"));
  const [shape, setShape] = useState("loop");
  const [hills, setHills] = useState("any");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [routes, setRoutes] = useState(null);
  const [on, setOn] = useState(0);
  const [saved, setSaved] = useState(() => savedRoutes(userId));

  const picked = routes && routes[on];
  const points = useMemo(() => (picked ? decodePolyline(picked.route) : null), [picked]);
  const isSaved = picked && saved.some((s) => s.route === picked.route);

  async function make() {
    const m = Number(distance) * (units === "mi" ? 1609.344 : 1000);
    if (!(m >= 1000 && m <= 42200) && !text.trim()) { setErr(units === "mi" ? "Pick a distance from 0.7 to 26 miles." : "Pick a distance from 1 to 42 km."); return; }
    setErr(""); setBusy("Finding You...");
    try {
      const here = await whereAmI();
      setBusy("Drawing Routes...");
      const out = await askForRoutes({ start: { lat: here.lat, lon: here.lon }, distanceM: m, shape, hills, text: text.trim() });
      if (!out.routes.length) setErr("No good route that length starts here. Try another distance, or Out and Back.");
      else { setRoutes(out.routes); setOn(0); }
    } catch (e) { setErr(e.message); }
    setBusy("");
  }

  if (picked) {
    return (
      <Sheet title={routes.length > 1 ? "Pick Your Route" : "Your Route"} onClose={props.onClose} footer={
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.7fr", gap: 8 }}>
          <button onClick={() => { setRoutes(null); setErr(""); }} style={Object.assign({}, ghostBtn, { minHeight: 56 })}>Back</button>
          <button onClick={() => props.onRun(picked)} style={ORANGE_BTN}>Run This Route</button>
        </div>}>
        <RouteMap points={points} style={{ height: "min(38vh, 320px)", borderRadius: 18 }} />
        <div role="radiogroup" aria-label="Routes" style={{ display: "grid", gap: 8, marginTop: 12 }}>
          {routes.map((r, i) => (
            <button key={r.route} role="radio" aria-checked={i === on} onClick={() => setOn(i)} style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", background: i === on ? "#fff7f0" : "#fff", border: "1.5px solid " + (i === on ? "#f97316" : BORDER), borderRadius: 16, padding: 9, color: INK }}>
              <RouteThumb route={r.route} size={48} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 18, fontWeight: 800, letterSpacing: "-.01em", fontVariantNumeric: "tabular-nums" }}>{far(r.distanceM, units)}</span>
                <span style={{ display: "block", fontSize: 13, color: MUTED, marginTop: 1 }}>{describeRoute(r, units)}</span>
              </span>
            </button>
          ))}
        </div>
        <button disabled={isSaved} onClick={() => setSaved(saveRoute(userId, picked))} style={{ width: "100%", background: "none", border: "none", color: isSaved ? FAINT : ACCENT, fontSize: 14.5, fontWeight: 700, minHeight: 46 }}>{isSaved ? "Saved on This Phone" : "Save This Route"}</button>
        <p style={Object.assign({}, body, { fontSize: 12.5, color: FAINT, textAlign: "center" })}>We can't check sidewalks, lighting or safety. Look it over before you go.</p>
        <p style={{ fontSize: 11.5, color: FAINT, textAlign: "center", margin: "6px 0 2px" }}>Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer" style={{ color: MUTED }}>Geoapify</a>, © OpenStreetMap</p>
      </Sheet>
    );
  }

  return (
    <Sheet title="Make a Route" onClose={props.onClose} footer={
      <>
        {err && <div role="alert" style={{ color: "#dc2626", fontSize: 14, fontWeight: 600, marginBottom: 10, textAlign: "center", textWrap: "balance" }}>{err}</div>}
        <button disabled={!!busy} onClick={make} style={Object.assign({}, ORANGE_BTN, { opacity: busy ? 0.7 : 1 })}>{busy || "Make My Routes"}</button>
      </>}>
      <NumField label={"Distance (" + units + ")"} decimal value={distance} onChange={setDistance} placeholder="3" />
      <div style={Object.assign({}, labelStyle, { margin: "16px 0 8px" })}>Shape</div>
      <Grid gap={8}>
        <Choice compact center label="Loop" selected={shape === "loop"} onClick={() => setShape("loop")} />
        <Choice compact center label="Out and Back" selected={shape === "out_back"} onClick={() => setShape("out_back")} />
      </Grid>
      <div style={Object.assign({}, labelStyle, { margin: "16px 0 8px" })}>Hills</div>
      <Grid cols={3} gap={8}>
        <Choice compact center label="Flat" selected={hills === "flat"} onClick={() => setHills("flat")} />
        <Choice compact center label="Any" selected={hills === "any"} onClick={() => setHills("any")} />
        <Choice compact center label="Hilly" selected={hills === "hilly"} onClick={() => setHills("hilly")} />
      </Grid>
      <label style={{ display: "block", marginTop: 16 }}>
        <div style={Object.assign({}, labelStyle, { marginBottom: 8 })}>Anything Else? (Optional)</div>
        <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Head north, avoid busy roads" style={fieldStyle} />
      </label>
      <p style={Object.assign({}, body, { fontSize: 12.5, color: FAINT, margin: "10px 0 4px" })}>Starts where you are now. Your start point goes to our map service.</p>
      {saved.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={Object.assign({}, labelStyle, { marginBottom: 4 })}>Saved Routes</div>
          {saved.map((s) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0", borderTop: "1px solid #f3f4f6" }}>
              <button onClick={() => { setRoutes([s]); setOn(0); }} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12, background: "none", border: "none", padding: 0, textAlign: "left", color: INK }}>
                <RouteThumb route={s.route} size={46} />
                <span style={{ minWidth: 0 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700 }}>{far(s.distanceM, units)}</span><span style={{ display: "block", fontSize: 12.5, color: FAINT }}>{describeRoute(s, units)}</span></span>
              </button>
              <button onClick={() => setSaved(forgetRoute(userId, s.id))} style={{ background: "none", border: "none", color: MUTED, fontSize: 13.5, fontWeight: 700, minHeight: 44, padding: "0 4px" }}>Remove</button>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
