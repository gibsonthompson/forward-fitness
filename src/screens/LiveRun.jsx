// Records a run: distance, time, pace, splits and the shape of the route.
// Points come from src/services/location.js and the maths from src/lib/runTracker.js.
import { useState, useEffect, useRef, useMemo } from "react";
import { appConfirm, useScrollLock } from "../ui/confirm";
import { newTrack, addPoint, pause, resume, elapsedS, currentPace, averagePace, routePath, finishTrack } from "../lib/runTracker";
import { formatClock, formatPace, KM_PER_MI } from "../lib/running";
import { startLocation, keepAwake, forgetPoints, RECORDS_WHEN_LOCKED } from "../services/location";
import { readLocal, writeLocal, clearLocal } from "../lib/localData";

const KEY = "ff-run-draft";
export const loadRunDraft = (userId) => {
  const d = readLocal(KEY, userId, null);
  return d && d.track && Array.isArray(d.track.points) ? d : null;
};
export const clearRunDraft = (userId) => { clearLocal(KEY, userId); forgetPoints(); };
const lastSeen = (d) => { const p = d.track.points[d.track.points.length - 1]; return Math.max(d.savedAt || 0, p ? p.t : d.track.startedAt); };
/** A run that was going when the app closed or reloaded, so it can reopen by itself. */
export const runInterrupted = (userId) => { const d = loadRunDraft(userId); return !!d && !d.track.pausedAt && Date.now() - lastSeen(d) < 6 * 3600e3; };

const DIM = "rgba(255,255,255,.6)";
const pill = { display: "inline-flex", alignItems: "center", gap: 7, borderRadius: 20, padding: "8px 13px", fontSize: 13, fontWeight: 700, background: "rgba(255,255,255,.1)" };
const paceText = (sPerKm, u) => (sPerKm && sPerKm < 3600 ? formatPace(sPerKm, u).split(" ")[0] : "--:--");

/** Must be held, so a pocket or a sweaty thumb can't end a run. */
function HoldButton(props) {
  const [held, setHeld] = useState(false);
  const timer = useRef(null);
  const down = (e) => { e.preventDefault(); setHeld(true); timer.current = setTimeout(() => { setHeld(false); props.onDone(); }, 900); };
  const up = () => { setHeld(false); clearTimeout(timer.current); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === "Enter" && !e.repeat) props.onDone(); }} style={Object.assign({ position: "relative", overflow: "hidden", touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }, props.style)}>
      <span style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,.28)", transformOrigin: "left", transform: held ? "scaleX(1)" : "scaleX(0)", transition: held ? "transform .9s linear" : "transform .15s" }} />
      <span style={{ position: "relative" }}>{props.children}</span>
    </button>
  );
}

export default function LiveRun(props) {
  const { userId, units, session, onFinish, onClose } = props;
  useScrollLock(true);
  const unitM = units === "mi" ? KM_PER_MI * 1000 : 1000;
  const [draft] = useState(() => loadRunDraft(userId)); // what was on the phone when this opened
  const [track, setTrack] = useState(draft ? draft.track : null);
  const [now, setNow] = useState(() => Date.now());
  const [fix, setFix] = useState(null); // latest accuracy in metres
  const [problem, setProblem] = useState(null);
  const [locked, setLocked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [away, setAway] = useState(0); // seconds the phone was locked or the app was hidden
  const ref = useRef(track);
  // The ref is the real one, so a batch of points and a button press can never work from an old copy.
  const update = (fn) => { ref.current = fn(ref.current); setTrack(ref.current); };
  const gps = useRef(null);
  const [closed, setClosed] = useState(false); // the app shut down in the middle of the run
  const saveNow = () => { if (ref.current) writeLocal(KEY, userId, { savedAt: Date.now(), track: ref.current, sessionId: session ? session.id : null }); };

  // Starts on the Ready screen, so there's already a signal when they press Start.
  useEffect(() => {
    setProblem(null);
    let live = true;
    const have = ref.current;
    const lastPoint = have && have.points[have.points.length - 1];
    const g = startLocation({
      after: have ? (lastPoint ? lastPoint.t : have.startedAt) : null,
      onError: setProblem,
      onPoints: (list) => {
        setProblem(null); setFix(list[list.length - 1].acc); setNow(Date.now());
        if (ref.current) update((t) => list.reduce(addPoint, t));
      },
    });
    gps.current = g;
    g.ready.then(({ continued }) => {
      const t = ref.current;
      // Nothing was recording while the app was closed, so don't count that time.
      if (!live || continued || attempt || !draft || !t || t.pausedAt) return;
      const end = lastSeen({ savedAt: draft.savedAt, track: t });
      if (Date.now() - end > 120000) { update((x) => pause(x, end)); setClosed(true); }
    });
    return () => { live = false; g.stop(); };
  }, [attempt]);

  const going = !!track && !track.pausedAt;
  useEffect(() => { gps.current.setRecording(going); }, [going, attempt]);
  useEffect(() => { if (going) return keepAwake(); }, [going]);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 500);
    const save = setInterval(saveNow, 5000); // a crash loses a few seconds at most
    let hidden = 0;
    const vis = () => {
      if (document.visibilityState === "hidden") { hidden = Date.now(); saveNow(); return; }
      setNow(Date.now());
      const t = ref.current;
      if (hidden && t && !t.pausedAt && Date.now() - hidden > 15000 && !RECORDS_WHEN_LOCKED) setAway((a) => a + Math.round((Date.now() - hidden) / 1000));
      hidden = 0;
    };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(tick); clearInterval(save); document.removeEventListener("visibilitychange", vis); saveNow(); };
  }, []);
  useEffect(() => { saveNow(); }, [track && track.pausedAt, !!track]);

  function start() { const t = Date.now(); setNow(t); update(() => newTrack(unitM, t)); }
  function toggle() { const t = Date.now(); setNow(t); setClosed(false); update((x) => (x.pausedAt ? resume(x, t) : pause(x, t))); }
  async function discard() {
    if (!(await appConfirm({ title: "Discard This Run?", message: "The route, distance and time are deleted.", confirmLabel: "Discard", cancelLabel: "Keep It", danger: true }))) return;
    ref.current = null; clearRunDraft(userId); onClose();
  }
  async function finish() {
    if (!ref.current.pausedAt) update((x) => pause(x, Date.now()));
    await gps.current.flush();
    const t = ref.current;
    if (!t) return;
    saveNow();
    if (t.distanceM < 100 || t.movingS < 60) {
      if (await appConfirm({ title: "Too Short to Save", message: "A run needs at least a minute and 100 meters.", confirmLabel: "Discard Run", cancelLabel: "Keep Going", danger: true })) { ref.current = null; clearRunDraft(userId); onClose(); }
      return;
    }
    onFinish(finishTrack(t, Date.now()), session);
  }

  const shown = track ? track.distanceM / unitM : 0;
  const W = 340, H = 210;
  const points = track ? track.points : null;
  const r = useMemo(() => (points ? routePath(points, W, H) : { d: "" }), [points]);
  const lastSplit = track && track.splits.length ? track.splits[track.splits.length - 1] : null;
  const signal = problem ? ["No GPS", "#f87171"] : fix == null ? ["Finding GPS", "#fbbf24"] : fix <= 15 ? ["GPS Ready", "#4ade80"] : fix <= 30 ? ["GPS Fair", "#fbbf24"] : ["GPS Weak", "#f87171"];
  const stats = [
    ["Time", formatClock(Math.floor(track ? elapsedS(track, now) : 0))],
    ["Pace Now", paceText(track && currentPace(track, now), units)],
    ["Average Pace", paceText(track && averagePace(track), units)],
    [units === "mi" ? "Last Mile" : "Last Km", lastSplit ? formatClock(lastSplit) : "--:--"],
  ];
  const round = { border: "none", borderRadius: 22, minHeight: 66, fontSize: 18, fontWeight: 800, color: "#fff" };

  return (
    <div role="dialog" aria-label="Record a run" style={{ position: "fixed", inset: 0, zIndex: 180, background: "#0b1220", color: "#fff", display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 520, display: "flex", flexDirection: "column", height: "100dvh", padding: "calc(12px + env(safe-area-inset-top)) 20px calc(16px + env(safe-area-inset-bottom))" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
          <span style={pill}><span style={{ width: 8, height: 8, borderRadius: "50%", background: signal[1] }} />{signal[0]}</span>
          {track && track.pausedAt && <span style={Object.assign({}, pill, { background: "#fbbf24", color: "#1a2332" })}>Paused</span>}
          {!track && <button onClick={onClose} aria-label="Close" style={{ background: "rgba(255,255,255,.1)", color: "#fff", border: "none", width: 42, height: 42, borderRadius: "50%", fontSize: 17 }}>✕</button>}
          {going && <button onClick={() => setLocked(true)} style={Object.assign({}, pill, { color: "#fff", border: "none", minHeight: 42 })}>Lock Buttons</button>}
        </div>

        {session && <div style={{ marginTop: 12, background: "rgba(249,115,22,.16)", color: "#fdba74", borderRadius: 14, padding: "10px 14px", fontSize: 14.5, fontWeight: 600, lineHeight: 1.4 }}>{props.sessionText}</div>}

        <div style={{ flex: "1 1 0", minHeight: 90, marginTop: 14, borderRadius: 22, background: "#111a2c", border: "1px solid rgba(255,255,255,.07)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", position: "relative" }}>
          <svg viewBox={"0 0 " + W + " " + H} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-label="Your route so far">
            <defs><pattern id="rg" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="rgba(255,255,255,.05)" strokeWidth="1" /></pattern></defs>
            <rect x="-400" y="-400" width="1200" height="1200" fill="url(#rg)" />
            {r.d && <path d={r.d} fill="none" stroke="#f97316" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />}
            {r.start && <circle cx={r.start.x} cy={r.start.y} r="5" fill="#4ade80" />}
            {r.end && <circle cx={r.end.x} cy={r.end.y} r="7" fill="#fff" stroke="#f97316" strokeWidth="4" />}
          </svg>
          {!r.d && <span style={{ position: "absolute", padding: "0 30px", textAlign: "center", fontSize: 14.5, color: DIM, lineHeight: 1.5, textWrap: "balance" }}>{track ? "Your route draws here as you move." : problem ? problem.message : "Your route will draw here."}</span>}
        </div>

        <div style={{ textAlign: "center", margin: "18px 0 14px" }}>
          <div style={{ fontSize: "min(25vw, 104px)", fontWeight: 800, letterSpacing: "-.05em", lineHeight: 0.92, fontVariantNumeric: "tabular-nums" }}>{shown.toFixed(2)}</div>
          <div style={{ fontSize: 16, color: DIM, fontWeight: 600, marginTop: 8 }}>{units === "mi" ? "Miles" : "Kilometers"}</div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
          {stats.map(([l, v]) => <div key={l} style={{ background: "#111a2c", borderRadius: 16, padding: "11px 14px" }}><div style={{ fontSize: 12.5, color: DIM, fontWeight: 600 }}>{l}</div><div style={{ fontSize: 27, fontWeight: 800, letterSpacing: "-.02em", fontVariantNumeric: "tabular-nums", marginTop: 1 }}>{v}</div></div>)}
        </div>

        {problem && track && <div role="alert" style={{ background: "rgba(248,113,113,.16)", color: "#fecaca", borderRadius: 14, padding: "10px 14px", fontSize: 13.5, lineHeight: 1.45, marginBottom: 10 }}>{problem.message}</div>}
        {closed && <div style={{ background: "rgba(251,191,36,.15)", color: "#fde68a", borderRadius: 14, padding: "10px 14px", fontSize: 13.5, lineHeight: 1.45, marginBottom: 10 }}>The app closed during your run, so it paused there. Everything up to that point is saved.</div>}
        {!problem && away > 0 && <div style={{ background: "rgba(251,191,36,.15)", color: "#fde68a", borderRadius: 14, padding: "10px 14px", fontSize: 13.5, lineHeight: 1.45, marginBottom: 10 }}>Your phone was locked for {formatClock(away)}. That part is a straight line, so your distance may read short.</div>}

        {!track && !problem && <p style={{ fontSize: 13.5, color: DIM, textAlign: "center", lineHeight: 1.45, margin: "0 0 12px", textWrap: "balance" }}>{RECORDS_WHEN_LOCKED ? "Once you start, you can lock your phone or open other apps. Just don't swipe Forward Fitness closed." : "Keep this open with the screen on while you run. The iPhone app records with the phone locked."}</p>}
        {!track && problem && <button onClick={() => setAttempt(attempt + 1)} style={Object.assign({}, round, { background: "rgba(255,255,255,.14)" })}>Try GPS Again</button>}
        {!track && !problem && <button onClick={start} style={Object.assign({}, round, { background: "linear-gradient(180deg,#fb8b3c,#ea580c)" })}>Start Run</button>}
        {going && <button onClick={toggle} style={Object.assign({}, round, { background: "rgba(255,255,255,.14)" })}>Pause</button>}
        {track && track.pausedAt && (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <HoldButton onDone={finish} style={Object.assign({}, round, { background: "#dc2626" })}>Hold to Finish</HoldButton>
              <button onClick={toggle} style={Object.assign({}, round, { background: "linear-gradient(180deg,#22b45a,#16a34a)" })}>Resume</button>
            </div>
            <button onClick={discard} style={{ width: "100%", background: "none", border: "none", color: DIM, fontSize: 14.5, fontWeight: 600, minHeight: 44, marginTop: 6 }}>Discard Run</button>
          </div>
        )}
      </div>
      {locked && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(11,18,32,.35)", display: "flex", alignItems: "flex-end", justifyContent: "center", padding: "0 20px calc(16px + env(safe-area-inset-bottom))", touchAction: "none" }}>
          <HoldButton onDone={() => setLocked(false)} style={Object.assign({}, round, { width: "100%", maxWidth: 480, background: "#334155" })}>Hold to Unlock</HoldButton>
        </div>
      )}
    </div>
  );
}
