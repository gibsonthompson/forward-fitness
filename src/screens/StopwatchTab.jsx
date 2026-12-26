// Lap timer: the big clock shows the current lap. Tapping Lap saves it and the clock
// restarts from zero while the session clock keeps counting. Timing is timestamp based,
// so it stays exact with the screen locked or the app closed.
import { useState, useEffect, useRef } from "react";
import { cardStyle, labelStyle, BORDER, shadowPrimary } from "../ui/theme";
import { appConfirm } from "../ui/confirm";
import { loadSessions, saveSession, flushPending, deleteSession, renameSession, pendingSessions } from "../services/stopwatch";
import { readLocal, writeLocal } from "../lib/localData";

const KEY = "ff-lap-timer";
// accumulated: session ms banked before the current run. lapMark: session ms when the current lap began.
const EMPTY = { startedAt: null, runStart: null, accumulated: 0, lapMark: 0, laps: [] };

function readState(userId) { return Object.assign({}, EMPTY, readLocal(KEY, userId, {})); }

function elapsedOf(st, now) {
  return st.accumulated + (st.runStart ? now - st.runStart : 0);
}

// 20.4s style for short times, 1:05 style past a minute.
export function secs(ms) {
  const t = Math.max(0, ms);
  if (t < 60000) return (Math.floor(t / 100) / 10).toFixed(1) + "s";
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  return m + ":" + String(s).padStart(2, "0");
}

// Big clock: 00:20.4
function clock(ms) {
  const t = Math.max(0, Math.floor(ms));
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const d = Math.floor((t % 1000) / 100);
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0") + "." + d;
}

// Session clock: 4:32 or 1:04:32
function long(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h ? h + ":" + pad(m) + ":" + pad(s) : m + ":" + pad(s);
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + ", " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

// Saved laps as [{ ms }], whatever shape the row was saved in.
function lapsOf(row) {
  const l = row && row.laps;
  if (l && Array.isArray(l.laps)) return l.laps.map((ms) => ({ ms }));
  if (l && Array.isArray(l.sets)) return l.sets.map((x) => ({ ms: x.hang || 0 }));
  return [];
}

// Keep the screen awake during a session, where the browser allows it.
function useWakeLock(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock = null;
    let gone = false;
    const get = () => navigator.wakeLock.request("screen").then((l) => { if (gone) l.release(); else lock = l; }).catch(() => {});
    get();
    const vis = () => { if (document.visibilityState === "visible") get(); };
    document.addEventListener("visibilitychange", vis);
    return () => { gone = true; document.removeEventListener("visibilitychange", vis); if (lock) lock.release().catch(() => {}); };
  }, [on]);
}

export default function StopwatchTab(props) {
  const flash = props.flash || (() => {});
  const userId = props.userId;
  const [st, setSt] = useState(() => readState(userId));
  const [now, setNow] = useState(Date.now());
  const [history, setHistory] = useState(null);
  const [histErr, setHistErr] = useState(false);
  const [saving, setSaving] = useState(false);
  const running = !!st.runStart;
  const raf = useRef(0);
  useWakeLock(running);

  useEffect(() => { writeLocal(KEY, userId, st); }, [st, userId]);

  useEffect(() => {
    if (!running) { setNow(Date.now()); return; }
    let last = 0;
    const tick = (t) => {
      if (t - last > 50) { last = t; setNow(Date.now()); }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [running]);

  async function refresh() {
    setHistErr(false);
    try {
      await flushPending(userId);
      const rows = await loadSessions();
      const local = pendingSessions(userId).map((p) => Object.assign({ id: p.localId, pending: true }, p));
      setHistory(local.concat(rows));
    } catch (e) {
      setHistErr(true);
      setHistory((h) => h || pendingSessions(userId).map((p) => Object.assign({ id: p.localId, pending: true }, p)));
    }
  }
  useEffect(() => { refresh(); }, []);

  const session = elapsedOf(st, now);
  const current = session - st.lapMark;
  const hasTime = session > 0;
  const lastLap = st.laps.length ? st.laps[st.laps.length - 1] : null;

  function start() {
    const t = Date.now();
    setSt((s) => Object.assign({}, s, { runStart: t, startedAt: s.startedAt || t }));
  }
  function stop() {
    const t = Date.now();
    setSt((s) => Object.assign({}, s, { runStart: null, accumulated: elapsedOf(s, t) }));
  }
  // Saves the current lap and restarts the big clock at zero. The session keeps going.
  function lap() {
    const t = Date.now();
    setSt((s) => {
      const e = elapsedOf(s, t);
      return Object.assign({}, s, { laps: s.laps.concat([e - s.lapMark]), lapMark: e });
    });
  }
  function clear() { setSt(Object.assign({}, EMPTY)); }

  async function finish() {
    if (saving) return;
    const e = elapsedOf(st, Date.now());
    // The lap in progress counts as the last lap if it has real time on it.
    const laps = st.laps.concat(e - st.lapMark >= 500 ? [e - st.lapMark] : []).map((ms) => Math.round(ms));
    if (!laps.length) { clear(); return; }
    setSaving(true);
    const res = await saveSession(userId, { title: null, started_at: new Date(st.startedAt).toISOString(), total_ms: e, laps: { type: "laps", laps } });
    setSaving(false);
    clear();
    flash(res.queued ? "Saved on this phone. It will sync when you're back online." : "Session saved");
    refresh();
  }

  async function reset() {
    if (st.laps.length) {
      const yes = await appConfirm({ title: "Reset the timer?", message: "The time and all " + st.laps.length + (st.laps.length === 1 ? " lap" : " laps") + " will be cleared and not saved.", confirmLabel: "Reset", cancelLabel: "Keep It", danger: true });
      if (!yes) return;
    }
    clear();
  }

  function removeLap(i) {
    setSt((s) => Object.assign({}, s, { laps: s.laps.filter((_, j) => j !== i) }));
  }

  const R = 112, C = 2 * Math.PI * R;
  const progress = ((current / 1000) % 60) / 60;
  const big = { width: "100%", border: "none", borderRadius: 18, minHeight: 72, fontSize: 22, fontWeight: 800 };

  return (
    <div>
      <div style={Object.assign({}, cardStyle, { padding: "16px 16px 18px" })}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Stat label="Session" value={long(session)} />
          <Stat label="Last Lap" value={lastLap === null ? "None yet" : secs(lastLap)} />
        </div>

        <div style={{ position: "relative", width: 260, height: 260, margin: "14px auto 10px" }}>
          <svg width="260" height="260" viewBox="0 0 260 260" style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>
            <circle cx="130" cy="130" r={R} fill="none" stroke="#f1f3f6" strokeWidth="12" />
            <circle cx="130" cy="130" r={R} fill="none" stroke={running ? "#1a73e8" : "#c3cad5"} strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} />
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <span style={{ padding: "4px 11px", borderRadius: 999, background: running ? "#eef4ff" : "#f3f5f8", color: running ? "#1a5fd0" : "#6b7280", fontSize: 13, fontWeight: 800 }}>{"Lap " + (st.laps.length + 1)}{hasTime && !running ? ", Paused" : ""}</span>
            <span style={{ fontSize: 50, fontWeight: 800, letterSpacing: "-.03em", fontVariantNumeric: "tabular-nums", color: "#1a2332", lineHeight: 1 }}>{clock(current)}</span>
          </div>
        </div>

        {running ? (
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
            <button onClick={lap} style={Object.assign({}, big, { color: "#fff", background: "linear-gradient(180deg,#2b7cf0,#1a73e8)", boxShadow: shadowPrimary })}>Lap</button>
            <button onClick={stop} style={Object.assign({}, big, { fontSize: 18, color: "#dc2626", background: "#fee2e2" })}>Stop</button>
          </div>
        ) : (
          <button onClick={start} style={Object.assign({}, big, { color: "#fff", background: "linear-gradient(180deg,#2b7cf0,#1a73e8)", boxShadow: shadowPrimary })}>{hasTime ? "Resume" : "Start"}</button>
        )}

        {!running && hasTime && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
            <button onClick={reset} style={{ border: "none", borderRadius: 14, minHeight: 50, fontSize: 15, fontWeight: 700, background: "#f3f5f8", color: "#1a2332" }}>Reset</button>
            <button onClick={finish} disabled={saving} style={{ border: "none", borderRadius: 14, minHeight: 50, fontSize: 15, fontWeight: 800, background: "#eef4ff", color: "#1a5fd0" }}>{saving ? "Saving..." : "Finish And Save"}</button>
          </div>
        )}
      </div>

      {st.laps.length > 0 && (
        <div style={cardStyle}>
          <div style={labelStyle}>Laps This Session</div>
          {st.laps.slice().reverse().map((ms, ri) => {
            const i = st.laps.length - 1 - ri;
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderTop: ri ? "1px solid #f1f3f6" : "none" }}>
                <span style={{ flexShrink: 0, minWidth: 30, height: 26, padding: "0 8px", borderRadius: 8, background: "#eef4ff", color: "#1a5fd0", fontSize: 12.5, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
                <span style={{ flex: 1, fontSize: 18, fontWeight: 800, color: "#1a2332", fontVariantNumeric: "tabular-nums" }}>{secs(ms)}</span>
                <button onClick={() => removeLap(i)} aria-label={"delete lap " + (i + 1)} style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 10, border: "none", background: "#fef2f2", color: "#dc2626", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>
            );
          })}
        </div>
      )}

      <History userId={userId} history={history} error={histErr} onRetry={refresh} onChange={refresh} flash={flash} />
    </div>
  );
}

function Stat(props) {
  return (
    <div style={{ background: "#f7f9fc", border: "1px solid " + BORDER, borderRadius: 12, padding: "8px 12px" }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: "#8a94a6" }}>{props.label}</div>
      <div style={{ fontSize: 19, fontWeight: 800, color: "#1a2332", fontVariantNumeric: "tabular-nums" }}>{props.value}</div>
    </div>
  );
}

function History(props) {
  const { history, error } = props;
  const [renaming, setRenaming] = useState(null);
  const [name, setName] = useState("");

  async function remove(s) {
    const yes = await appConfirm({ title: "Delete this session?", message: "It will be removed from your history.", confirmLabel: "Delete", danger: true });
    if (!yes) return;
    try { await deleteSession(props.userId, s.id); props.onChange(); } catch (e) { props.flash("Couldn't delete. Check your connection."); }
  }
  async function saveName(s) {
    setRenaming(null);
    if ((s.title || "") === name.trim()) return;
    try { await renameSession(s.id, name.trim()); props.onChange(); } catch (e) { props.flash("Couldn't rename. Check your connection."); }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <div style={Object.assign({}, labelStyle, { margin: "8px 4px 10px" })}>History</div>
      {history === null && !error && <div style={Object.assign({}, cardStyle, { textAlign: "center", color: "#9ca3af", fontSize: 14 })}>Loading sessions...</div>}
      {error && (
        <div style={Object.assign({}, cardStyle, { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 })}>
          <span style={{ fontSize: 14, color: "#6b7280" }}>Couldn't load your history.</span>
          <button onClick={props.onRetry} style={{ background: "#eef4ff", color: "#1a73e8", border: "none", borderRadius: 10, padding: "10px 14px", fontSize: 14, fontWeight: 700 }}>Try Again</button>
        </div>
      )}
      {history && history.length === 0 && !error && (
        <div style={Object.assign({}, cardStyle, { textAlign: "center", padding: "24px 16px" })}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#1a2332" }}>No Sessions Yet</div>
          <div style={{ fontSize: 13.5, color: "#6b7280", marginTop: 4, textWrap: "balance" }}>Stop the timer and tap Finish And Save. Every lap lands here.</div>
        </div>
      )}
      {(history || []).map((s) => {
        const laps = lapsOf(s);
        const best = laps.reduce((a, x) => Math.max(a, x.ms), 0);
        return (
          <div key={s.id} style={cardStyle}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                {renaming === s.id ? (
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => saveName(s)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} enterKeyHint="done" placeholder="Session name" style={{ width: "100%", boxSizing: "border-box", background: "#f7f9fc", border: "1px solid #e3e8ef", borderRadius: 8, padding: "6px 10px", fontSize: 16, outline: "none" }} />
                ) : (
                  <button onClick={() => { if (s.pending) return; setRenaming(s.id); setName(s.title || ""); }} style={{ background: "none", border: "none", padding: 0, textAlign: "left", fontSize: 15.5, fontWeight: 700, color: "#1a2332" }}>{s.title || fmtDate(s.started_at)}</button>
                )}
                <div style={{ fontSize: 12.5, color: "#8a94a6", marginTop: 2 }}>{s.title ? fmtDate(s.started_at) : ""}{s.pending ? (s.title ? ". " : "") + "Waiting to sync." : ""}</div>
              </div>
              <button onClick={() => remove(s)} style={{ flexShrink: 0, background: "#fef2f2", border: "none", borderRadius: 8, color: "#dc2626", fontSize: 12.5, fontWeight: 700, padding: "5px 10px" }}>Delete</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 10 }}>
              <Mini label="Laps" value={laps.length} color="#1a5fd0" bg="#eef4ff" />
              <Mini label="Session" value={long(s.total_ms)} color="#b45309" bg="#fffbeb" />
              <Mini label="Longest" value={secs(best)} color="#15803d" bg="#f0fdf4" />
            </div>
            {laps.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {laps.map((x, i) => (
                  <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 9px", borderRadius: 9, fontSize: 12.5, fontVariantNumeric: "tabular-nums", background: x.ms === best ? "#f0fdf4" : "#f5f7fa", border: "1px solid " + (x.ms === best ? "#bbf7d0" : BORDER), color: "#1a2332" }}>
                    <b style={{ color: "#1a5fd0" }}>{i + 1}</b>
                    <span>{secs(x.ms)}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Mini(props) {
  return (
    <div style={{ background: props.bg, borderRadius: 10, padding: "7px 10px" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: props.color, opacity: 0.8 }}>{props.label}</div>
      <div style={{ fontSize: 16, fontWeight: 800, color: props.color, fontVariantNumeric: "tabular-nums" }}>{props.value}</div>
    </div>
  );
}
