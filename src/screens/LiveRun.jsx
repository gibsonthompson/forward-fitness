// Records a run: distance, time, pace, splits and the shape of the route.
// Points come from src/services/location.js and the maths from src/lib/runTracker.js.
import { useState, useEffect, useRef } from "react";
import { appConfirm, useScrollLock } from "../ui/confirm";
import { newTrack, addPoint, pause, resume, elapsedS, currentPace, averagePace, finishTrack, splitSpeech } from "../lib/runTracker";
import { formatClock, formatPace, KM_PER_MI } from "../lib/running";
import { startLocation, keepAwake, forgetPoints, say, RECORDS_WHEN_LOCKED } from "../services/location";
import RouteMap from "../ui/RouteMap";
import { INK, MUTED, FAINT, ACCENT } from "../ui/form";
import { offRouteM, offCount, isOff } from "../lib/routeGuide";
import { newId } from "../lib/newId";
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

const VOICE_KEY = "ff-run-voice";
const ORANGE = "linear-gradient(180deg,#fb8b3c,#ea580c)";
const lift = "0 2px 10px rgba(16,24,40,.18)";
const pill = { display: "inline-flex", alignItems: "center", gap: 7, borderRadius: 22, minHeight: 44, padding: "0 15px", fontSize: 14, fontWeight: 700, background: "#fff", color: INK, boxShadow: lift, whiteSpace: "nowrap" };
const side = { width: 58, height: 58, borderRadius: "50%", border: "none", background: "#eef1f5", color: INK, display: "flex", alignItems: "center", justifyContent: "center" };
const icon = { width: 23, height: 23, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" };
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
  const [here, setHere] = useState(null);
  const [voice, setVoice] = useState(() => localStorage.getItem(VOICE_KEY) !== "off");
  const [problem, setProblem] = useState(null);
  const [locked, setLocked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const guide = (draft ? draft.guide : props.guide) || null; // a planned route: [{ lat, lon }]
  const [street, setStreet] = useState(null);
  const [off, setOff] = useState(0); // fixes in a row away from it
  const [away, setAway] = useState(0); // seconds the phone was locked or the app was hidden
  const ref = useRef(track);
  // The ref is the real one, so a batch of points and a button press can never work from an old copy.
  const update = (fn) => { ref.current = fn(ref.current); setTrack(ref.current); };
  const gps = useRef(null);
  const [closed, setClosed] = useState(false); // the app shut down in the middle of the run
  const saveNow = () => { if (ref.current) writeLocal(KEY, userId, { savedAt: Date.now(), track: ref.current, sessionId: session ? session.id : null, guide }); };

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
        setProblem(null); setFix(list[list.length - 1].acc); if (list[list.length - 1].acc <= 60) setHere(list[list.length - 1]); setNow(Date.now());
        if (ref.current) update((t) => list.reduce(addPoint, t));
        if (guide && ref.current) setOff((n) => list.slice(-5).reduce((c, p) => offCount(c, p, guide), n));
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
  useEffect(() => { gps.current.setRecording(going, voice, ref.current, units); }, [going, attempt, voice]);
  const splitCount = track ? track.splits.length : 0;
  const spoken = useRef(splitCount); // splits from before a reload were already read out
  useEffect(() => { if (splitCount > spoken.current && voice) say(splitSpeech(ref.current)); spoken.current = splitCount; }, [splitCount]);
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
  function toggleVoice() {
    const on = !voice;
    setVoice(on); localStorage.setItem(VOICE_KEY, on ? "on" : "off");
    if (on) say("Voice on"); // browsers only allow speech that began with a tap
  }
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
    // Kept with the run, so saving it again after a restart can't make a second copy. Running on makes it a new one.
    if (!t.saveId || t.saveAtM !== t.distanceM) update((x) => Object.assign({}, x, { saveId: newId(), saveAtM: x.distanceM }));
    saveNow();
    if (t.distanceM < 100 || t.movingS < 60) {
      if (await appConfirm({ title: "Too Short to Save", message: "A run needs at least a minute and 100 meters.", confirmLabel: "Discard Run", cancelLabel: "Keep Going", danger: true })) { ref.current = null; clearRunDraft(userId); onClose(); }
      return;
    }
    onFinish(Object.assign(finishTrack(t, Date.now()), { saveId: ref.current.saveId }), session);
  }

  const shown = track ? track.distanceM / unitM : 0;
  const lastSplit = track && track.splits.length ? track.splits[track.splits.length - 1] : null;
  // Up to 30 m is good enough to record with. Only say something when they can do something about it.
  const signal = problem ? ["No GPS", "#ef4444"] : fix == null ? ["Finding GPS", "#f59e0b"] : fix <= 30 ? ["GPS Ready", "#16a34a"] : ["GPS Weak", "#ef4444"];
  const stats = [
    ["Time", formatClock(Math.floor(track ? elapsedS(track, now) : 0))],
    ["Pace", paceText(track && currentPace(track, now), units)],
    ["Average", paceText(track && averagePace(track), units)],
  ];
  const paused = !!(track && track.pausedAt);
  const astray = going && guide && isOff(off) ? offRouteM(here, guide) : 0;
  const big = { border: "none", borderRadius: 20, minHeight: 62, fontSize: 17.5, fontWeight: 800, color: "#fff", width: "100%" };
  const note = { borderRadius: 14, padding: "10px 14px", fontSize: 13.5, lineHeight: 1.45, marginBottom: 12, textWrap: "balance" };

  return (
    <div role="dialog" aria-label="Record a run" style={{ position: "fixed", inset: 0, zIndex: 180, background: "#eef2f7", color: INK, display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 520, display: "flex", flexDirection: "column", height: "100dvh", position: "relative" }}>
        <div style={{ flex: "1 1 0", minHeight: 150, position: "relative", display: "flex", marginBottom: -24 }}>
          <RouteMap live snap onStreet={setStreet} pad={24} points={track ? track.points : null} guide={guide} here={here} centerTop="calc(68px + env(safe-area-inset-top))" empty={problem ? "" : track ? "Your route draws here as you move." : "Finding you on the map..."} style={{ flex: 1 }} />
          <div style={{ position: "absolute", top: "calc(12px + env(safe-area-inset-top))", left: 14, right: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, pointerEvents: "none" }}>
            <span style={pill}><span style={{ width: 9, height: 9, borderRadius: "50%", background: signal[1] }} />{signal[0]}</span>
            {!track && <button onClick={onClose} aria-label="Close" style={Object.assign({}, pill, { border: "none", width: 44, padding: 0, justifyContent: "center", fontSize: 17, pointerEvents: "auto" })}>✕</button>}
            {paused && <span style={Object.assign({}, pill, { background: "#fbbf24" })}>Paused</span>}
          </div>
          {street && !astray && <div style={Object.assign({}, pill, { position: "absolute", left: 14, bottom: 38, maxWidth: "calc(100% - 84px)", minHeight: 38, pointerEvents: "none" })}><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{street}</span></div>}
          {astray > 0 && <div role="alert" style={{ position: "absolute", left: 14, right: 14, bottom: 66, background: ACCENT, color: "#fff", borderRadius: 16, padding: "12px 16px", fontSize: 15, fontWeight: 700, textAlign: "center", boxShadow: lift }}>Off Route. It's {units === "mi" ? Math.round(astray * 3.28084 / 10) * 10 + " ft" : Math.round(astray / 5) * 5 + " m"} away.</div>}
        </div>

        <div style={{ position: "relative", background: "#fff", borderRadius: "26px 26px 0 0", boxShadow: "0 -6px 24px rgba(16,24,40,.12)", padding: "18px 20px calc(16px + env(safe-area-inset-bottom))" }}>
          {session && <div style={Object.assign({}, note, { background: "#fff1e6", color: "#9a3412", fontWeight: 700 })}>{props.sessionText}</div>}
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: "min(23vw, 92px)", fontWeight: 800, letterSpacing: "-.05em", lineHeight: 0.95, fontVariantNumeric: "tabular-nums" }}>{shown.toFixed(2)}</div>
            <div style={{ fontSize: 15, color: MUTED, fontWeight: 600, marginTop: 5 }}>{units === "mi" ? "Miles" : "Kilometers"}</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", margin: "16px 0 6px" }}>
            {stats.map(([l, v], i) => <div key={l} style={{ textAlign: "center", borderLeft: i ? "1px solid #eaeef3" : "none" }}><div style={{ fontSize: "min(7vw, 28px)", fontWeight: 800, letterSpacing: "-.03em", fontVariantNumeric: "tabular-nums" }}>{v}</div><div style={{ fontSize: 13, color: MUTED, fontWeight: 600, marginTop: 1 }}>{l}</div></div>)}
          </div>
          <div style={{ minHeight: 24, margin: "6px 0 12px", textAlign: "center", fontSize: 14, fontWeight: 700, color: "#c2410c", fontVariantNumeric: "tabular-nums" }}>{lastSplit ? (units === "mi" ? "Mile " : "Km ") + splitCount + " in " + formatClock(lastSplit) : !track && !problem ? <span style={{ color: FAINT, fontWeight: 600 }}>{fix > 15 ? "GPS gets sharper outside" : RECORDS_WHEN_LOCKED ? "Records with your phone locked" : "Keep the screen on while you run"}</span> : null}</div>

          {problem && <div role="alert" style={Object.assign({}, note, { background: "#fef2f2", color: "#b91c1c" })}>{problem.message}</div>}
          {closed && <div style={Object.assign({}, note, { background: "#fffbeb", color: "#92400e" })}>The app closed during your run, so it paused there. Everything up to that point is saved.</div>}
          {!problem && away > 0 && <div style={Object.assign({}, note, { background: "#fffbeb", color: "#92400e" })}>Your phone was locked for {formatClock(away)}. That part is a straight line, so your distance may read short.</div>}

          {!track && problem && <button onClick={() => setAttempt(attempt + 1)} style={Object.assign({}, big, { background: "#eef1f5", color: INK })}>Try GPS Again</button>}
          {!track && !problem && <button onClick={start} style={Object.assign({}, big, { background: ORANGE, boxShadow: "0 8px 20px rgba(234,88,12,.25)" })}>Start Run</button>}
          {going && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 30 }}>
              <button onClick={toggleVoice} aria-pressed={voice} aria-label={voice ? "Voice On" : "Voice Off"} style={Object.assign({}, side, voice ? null : { color: FAINT })}><svg {...icon}><path d="M11 5L6 9H3v6h3l5 4z" />{voice ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="M16 9l5 6M21 9l-5 6" />}</svg></button>
              <button onClick={toggle} aria-label="Pause" style={{ width: 84, height: 84, borderRadius: "50%", border: "none", background: ORANGE, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 8px 20px rgba(234,88,12,.3)" }}><svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor"><rect x="5.5" y="4" width="4.6" height="16" rx="1.6" /><rect x="13.9" y="4" width="4.6" height="16" rx="1.6" /></svg></button>
              <button onClick={() => setLocked(true)} aria-label="Lock Buttons" style={side}><svg {...icon}><rect x="5" y="11" width="14" height="9.5" rx="2.5" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></svg></button>
            </div>
          )}
          {paused && (
            <div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <HoldButton onDone={finish} style={Object.assign({}, big, { background: INK })}>Hold to Finish</HoldButton>
                <button onClick={toggle} style={Object.assign({}, big, { background: ORANGE })}>Resume</button>
              </div>
              <button onClick={discard} style={{ width: "100%", background: "none", border: "none", color: MUTED, fontSize: 14.5, fontWeight: 600, minHeight: 44, marginTop: 4 }}>Discard Run</button>
            </div>
          )}
        </div>
      </div>
      {locked && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(16,24,40,.3)", display: "flex", alignItems: "flex-end", justifyContent: "center", padding: "0 20px calc(26px + env(safe-area-inset-bottom))", touchAction: "none" }}>
          <HoldButton onDone={() => setLocked(false)} style={Object.assign({}, big, { maxWidth: 480, background: INK })}>Hold to Unlock</HoldButton>
        </div>
      )}
    </div>
  );
}
