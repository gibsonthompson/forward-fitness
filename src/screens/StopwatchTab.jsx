// Stopwatch: lap times while the clock keeps running, with saved history.
// Timing is based on timestamps, so it stays exact with the screen locked or the app closed.
import { useState, useEffect, useRef } from "react";
import { cardStyle, labelStyle, BORDER, shadowSm, shadowPrimary } from "../ui/theme";
import { appConfirm } from "../ui/confirm";
import { loadSessions, saveSession, flushPending, deleteSession, renameSession, pendingSessions } from "../services/stopwatch";

const KEY = "ff-stopwatch";
const EMPTY = { startedAt: null, runStart: null, accumulated: 0, laps: [] };

function readState() {
  try { return Object.assign({}, EMPTY, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { return Object.assign({}, EMPTY); }
}

export function fmt(ms, short) {
  const t = Math.max(0, Math.floor(ms));
  const h = Math.floor(t / 3600000);
  const m = Math.floor((t % 3600000) / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const cs = Math.floor((t % 1000) / 10);
  const pad = (n) => String(n).padStart(2, "0");
  if (h > 0) return h + ":" + pad(m) + ":" + pad(s) + (short ? "" : "." + Math.floor(cs / 10));
  return pad(m) + ":" + pad(s) + "." + pad(cs);
}

function elapsedOf(st, now) {
  return st.accumulated + (st.runStart ? now - st.runStart : 0);
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + ", " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

// Keep the screen awake while timing, where the browser allows it.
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
  const [st, setSt] = useState(readState);
  const [now, setNow] = useState(Date.now());
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState(null);
  const [histErr, setHistErr] = useState(false);
  const [saving, setSaving] = useState(false);
  const running = !!st.runStart;
  const raf = useRef(0);
  useWakeLock(running);

  // Persist every change so a reload or app switch never loses a running session.
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* blocked */ } }, [st]);

  useEffect(() => {
    if (!running) { setNow(Date.now()); return; }
    let last = 0;
    const tick = (t) => {
      if (t - last > 30) { last = t; setNow(Date.now()); }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [running]);

  async function refresh() {
    setHistErr(false);
    try {
      await flushPending();
      const rows = await loadSessions();
      const local = pendingSessions().map((p) => Object.assign({ id: p.localId, pending: true }, p));
      setHistory(local.concat(rows));
    } catch (e) {
      setHistErr(true);
      setHistory((h) => h || pendingSessions().map((p) => Object.assign({ id: p.localId, pending: true }, p)));
    }
  }
  useEffect(() => { refresh(); }, []);

  const elapsed = elapsedOf(st, now);
  const lastTotal = st.laps.length ? st.laps[st.laps.length - 1].total : 0;
  const currentLap = elapsed - lastTotal;

  function start() {
    const t = Date.now();
    setSt((s) => Object.assign({}, s, { runStart: t, startedAt: s.startedAt || new Date(t).toISOString() }));
  }
  function stop() {
    const t = Date.now();
    setSt((s) => Object.assign({}, s, { runStart: null, accumulated: elapsedOf(s, t) }));
  }
  function mark() {
    const t = Date.now();
    if (navigator.vibrate) navigator.vibrate(12);
    setSt((s) => {
      const total = elapsedOf(s, t);
      const prev = s.laps.length ? s.laps[s.laps.length - 1].total : 0;
      return Object.assign({}, s, { laps: s.laps.concat([{ total, lap: total - prev, label: "" }]) });
    });
  }
  function clear() { setSt(Object.assign({}, EMPTY)); setEditing(null); }

  async function finish() {
    if (saving) return;
    const total = elapsedOf(st, Date.now());
    if (total <= 0) return;
    setSaving(true);
    const marks = st.laps.map((l) => ({ total: Math.round(l.total), lap: Math.round(l.lap), label: (l.label || "").trim() }));
    const res = await saveSession({ title: null, started_at: st.startedAt || new Date().toISOString(), total_ms: total, laps: marks });
    setSaving(false);
    clear();
    flash(res.queued ? "Saved on this phone. It will sync when you're back online." : "Session saved");
    refresh();
  }
  // Reset clears the clock and laps without saving. Asks first only when there are laps to lose.
  async function reset() {
    if (st.laps.length) {
      const yes = await appConfirm({ title: "Reset the timer?", message: "The time and all " + st.laps.length + (st.laps.length === 1 ? " lap" : " laps") + " will be cleared and not saved.", confirmLabel: "Reset", cancelLabel: "Keep It", danger: true });
      if (!yes) return;
    }
    clear();
  }
  // Removing a lap folds its time into the next lap, so the total stays exact.
  function removeLap(i) {
    setEditing(null);
    setSt((s) => {
      const kept = s.laps.filter((_, j) => j !== i);
      let prev = 0;
      return Object.assign({}, s, { laps: kept.map((l) => { const out = Object.assign({}, l, { lap: l.total - prev }); prev = l.total; return out; }) });
    });
  }
  function setLabel(i, label) {
    setSt((s) => Object.assign({}, s, { laps: s.laps.map((l, j) => (j === i ? Object.assign({}, l, { label }) : l)) }));
  }

  // Fastest and slowest laps, once there are enough to compare.
  let fast = -1, slow = -1;
  if (st.laps.length >= 3) {
    st.laps.forEach((l, i) => {
      if (fast < 0 || l.lap < st.laps[fast].lap) fast = i;
      if (slow < 0 || l.lap > st.laps[slow].lap) slow = i;
    });
  }

  const hasTime = elapsed > 0;
  const bigBtn = { width: 96, height: 96, borderRadius: "50%", border: "none", fontSize: 17, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", padding: 0 };

  return (
    <div>
      <div style={Object.assign({}, cardStyle, { padding: "18px 16px 20px" })}>
        <div style={{ textAlign: "center", padding: "6px 0 2px" }}>
          <div style={{ fontSize: elapsed >= 3600000 ? 52 : 64, fontWeight: 800, letterSpacing: "-.03em", fontVariantNumeric: "tabular-nums", color: "#1a2332", lineHeight: 1 }}>{fmt(elapsed)}</div>
          <div style={{ marginTop: 10, minHeight: 22, fontSize: 14, color: "#6b7280", fontVariantNumeric: "tabular-nums" }}>
            {st.laps.length > 0 && <span>Lap {st.laps.length + 1}: <b style={{ color: "#1a73e8" }}>{fmt(currentLap)}</b></span>}
            {!st.laps.length && <span>{running ? "Tap Lap at the end of each lap" : hasTime ? "Paused" : "Start, then tap Lap each time around"}</span>}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 20, padding: "0 8px" }}>
          {running ? (
            <button onClick={mark} style={Object.assign({}, bigBtn, { background: "#eef1f5", color: "#1a2332" })}>Lap</button>
          ) : hasTime ? (
            <button onClick={reset} style={Object.assign({}, bigBtn, { background: "#eef1f5", color: "#1a2332" })}>Reset</button>
          ) : (
            <button disabled style={Object.assign({}, bigBtn, { background: "#f3f5f8", color: "#c3cad5" })}>Lap</button>
          )}
          {running ? (
            <button onClick={stop} style={Object.assign({}, bigBtn, { background: "#fee2e2", color: "#dc2626" })}>Stop</button>
          ) : (
            <button onClick={start} style={Object.assign({}, bigBtn, { background: "linear-gradient(180deg,#2b7cf0,#1a73e8)", color: "#fff", boxShadow: shadowPrimary })}>{hasTime ? "Resume" : "Start"}</button>
          )}
        </div>
        {!running && hasTime && (
          <button onClick={finish} disabled={saving} style={{ width: "100%", marginTop: 18, background: "#eef4ff", color: "#1a5fd0", border: "none", borderRadius: 14, padding: "14px", minHeight: 50, fontSize: 15.5, fontWeight: 800 }}>{saving ? "Saving..." : "Save Session"}</button>
        )}
      </div>

      {st.laps.length > 0 && (
        <div style={cardStyle}>
          <div style={labelStyle}>Laps</div>
          {st.laps.slice().reverse().map((l, ri) => {
            const i = st.laps.length - 1 - ri;
            const tone = i === fast ? "#16a34a" : i === slow ? "#dc2626" : "#1a2332";
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderTop: ri ? "1px solid #f1f3f6" : "none" }}>
                <span style={{ flexShrink: 0, minWidth: 30, height: 26, padding: "0 8px", borderRadius: 8, background: "#eef4ff", color: "#1a5fd0", fontSize: 12.5, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  {editing === i ? (
                    <input autoFocus value={l.label} onChange={(e) => setLabel(i, e.target.value)} onBlur={() => setEditing(null)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} enterKeyHint="done" placeholder="Lap name" style={{ width: "100%", boxSizing: "border-box", background: "#f7f9fc", border: "1px solid #e3e8ef", borderRadius: 8, padding: "7px 10px", fontSize: 16, outline: "none" }} />
                  ) : (
                    <button onClick={() => setEditing(i)} style={{ background: "none", border: "none", padding: 0, textAlign: "left", fontSize: 14.5, fontWeight: 600, color: l.label ? "#1a2332" : "#9ca3af" }}>{l.label || "Lap " + (i + 1)}</button>
                  )}
                  {i === fast && <span style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "#16a34a" }}>Fastest</span>}
                  {i === slow && <span style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "#dc2626" }}>Slowest</span>}
                </span>
                <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                  <span style={{ display: "block", fontSize: 17, fontWeight: 800, color: tone }}>{fmt(l.lap)}</span>
                  <span style={{ display: "block", fontSize: 12, color: "#8a94a6" }}>Total {fmt(l.total)}</span>
                </span>
                <button onClick={() => removeLap(i)} aria-label={"delete lap " + (i + 1)} style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 10, border: "none", background: "#fef2f2", color: "#dc2626", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>
            );
          })}
        </div>
      )}

      <History history={history} error={histErr} onRetry={refresh} onChange={refresh} flash={flash} />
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
    try { await deleteSession(s.id); props.onChange(); } catch (e) { props.flash("Couldn't delete. Check your connection."); }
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
          <div style={{ fontSize: 13.5, color: "#6b7280", marginTop: 4, textWrap: "pretty" }}>When you tap Save, the session and every lap land here.</div>
        </div>
      )}
      {(history || []).map((s) => {
        const marks = Array.isArray(s.laps) ? s.laps : (s.laps && s.laps.marks) || [];
        let fast = -1;
        if (marks.length >= 2) marks.forEach((m, i) => { if (fast < 0 || m.lap < marks[fast].lap) fast = i; });
        return (
          <div key={s.id} style={cardStyle}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                {renaming === s.id ? (
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => saveName(s)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} enterKeyHint="done" placeholder="Session name" style={{ width: "100%", boxSizing: "border-box", background: "#f7f9fc", border: "1px solid #e3e8ef", borderRadius: 8, padding: "6px 10px", fontSize: 16, outline: "none" }} />
                ) : (
                  <button onClick={() => { if (s.pending) return; setRenaming(s.id); setName(s.title || ""); }} style={{ background: "none", border: "none", padding: 0, textAlign: "left", fontSize: 15.5, fontWeight: 700, color: "#1a2332" }}>{s.title || fmtDate(s.started_at)}</button>
                )}
                <div style={{ fontSize: 12.5, color: "#8a94a6", marginTop: 2 }}>{s.title ? fmtDate(s.started_at) + ". " : ""}{marks.length} {marks.length === 1 ? "lap" : "laps"}{s.pending ? ". Waiting to sync." : ""}</div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: "#1a2332" }}>{fmt(s.total_ms)}</div>
                <button onClick={() => remove(s)} style={{ marginTop: 6, background: "#fef2f2", border: "none", borderRadius: 8, color: "#dc2626", fontSize: 12.5, fontWeight: 700, padding: "5px 10px" }}>Delete</button>
              </div>
            </div>
            {marks.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {marks.map((m, i) => (
                  <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 9px", borderRadius: 9, fontSize: 12.5, fontVariantNumeric: "tabular-nums", background: i === fast ? "#f0fdf4" : "#f5f7fa", border: "1px solid " + (i === fast ? "#bbf7d0" : BORDER), color: "#1a2332" }}>
                    <b style={{ color: "#1a5fd0" }}>{m.label || i + 1}</b>
                    <span>{fmt(m.lap)}</span>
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
