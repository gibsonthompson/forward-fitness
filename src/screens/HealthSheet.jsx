// Apple Health: what it does, turning it on and off, and what to do when Apple's permission is off.
import { useState, useEffect } from "react";
import { Sheet, Toggle, ghostBtn, body, MUTED, ACCENT } from "../ui/form";
import { primaryBtn } from "../ui/theme";
import { healthState, connectHealth, disconnectHealth, canSaveToHealth } from "../services/health";

const count = (n) => n + (n === 1 ? " run" : " runs");

export default function HealthSheet(props) {
  const { userId } = props;
  const [on, setOn] = useState(() => healthState(userId).on);
  const [canSave, setCanSave] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { text, bad }

  // They may have just come back from changing it in the Health app.
  useEffect(() => {
    if (!on) return;
    const look = () => { if (document.visibilityState === "visible") canSaveToHealth().then(setCanSave); };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [on]);

  async function check() {
    setBusy(true); setNote(null);
    try {
      const r = await props.onCheck();
      if (!r) setNote({ text: "Finish your run in progress first." });
      else if (r.waiting.length) setNote({ text: count(r.waiting.length) + " waiting on the Run tab." });
      else setNote({ text: r.added ? "Added " + count(r.added) + " to your log." : "No new runs found." });
    } catch (e) { console.warn("health", e); setNote({ text: "Couldn't check for runs. Try again.", bad: true }); }
    setBusy(false);
  }
  async function toggle(v) {
    if (busy) return;
    if (!v) { disconnectHealth(userId); setOn(false); setNote(null); return; }
    setBusy(true); setNote(null);
    try { setCanSave(await connectHealth(userId)); setOn(true); }
    catch (e) { console.warn("health", e); setNote({ text: "Couldn't connect. Try again.", bad: true }); setBusy(false); return; }
    await check();
  }

  const row = (title, text) => (
    <div style={{ padding: "12px 0", borderBottom: "1px solid #f3f4f6" }}>
      <div style={{ fontSize: 15, fontWeight: 700 }}>{title}</div>
      <div style={{ fontSize: 13.5, color: MUTED, marginTop: 2, lineHeight: 1.45, textWrap: "balance" }}>{text}</div>
    </div>
  );
  return (
    <Sheet title="Apple Health" onClose={props.onClose} footer={on
      ? <button onClick={check} disabled={busy} style={Object.assign({}, ghostBtn, { color: ACCENT, opacity: busy ? 0.6 : 1 })}>{busy ? "Checking..." : "Check for New Runs"}</button>
      : <button onClick={() => toggle(true)} disabled={busy} style={Object.assign({}, primaryBtn, { opacity: busy ? 0.6 : 1 })}>{busy ? "Connecting..." : "Connect Apple Health"}</button>}>
      {on && <Toggle label="Connected" sub="On this iPhone" on={on} onChange={toggle} />}
      {row("Saves Your Training", "Lifting workouts and recorded runs count toward your rings.")}
      {row("Brings In Watch Runs", "Distance, route and heart rate, starting 30 days back.")}
      {row("Stays Private", "Runs you bring in are kept in your account. Never used for ads.")}
      {on && !canSave && (
        <div style={{ background: "#fffbeb", color: "#92400e", borderRadius: 14, padding: "12px 16px", marginTop: 14, fontSize: 14, lineHeight: 1.5 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>Saving Is Turned Off</div>
          <div>1. Open the <b>Health</b> app.</div>
          <div>2. Tap your photo, then <b>Apps</b>.</div>
          <div>3. Tap <b>ForwardFit</b>, then <b>Turn On All</b>.</div>
        </div>
      )}
      {note && <p role="status" style={Object.assign({}, body, { marginTop: 14, fontWeight: 600, color: note.bad ? "#dc2626" : "#374151" })}>{note.text}</p>}
    </Sheet>
  );
}
