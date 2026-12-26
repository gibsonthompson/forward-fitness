// Asks before deleting an account for good. They type a word, so it can't happen by accident.
import { useState } from "react";
import { fieldStyle } from "../ui/theme";
import { Sheet, INK, MUTED } from "../ui/form";
import { whyFailed } from "../services/signedIn";

const GONE = ["Workouts, runs and routes", "Food, goals and settings", "Posts, photos and comments", "Friends and your username"];

/** onDelete(): deletes everything and signs out. Throws when it couldn't. */
export default function DeleteAccount({ handle, waiting, hasHealth, onDelete, onClose }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = typed.trim().toLowerCase() === "delete";

  async function go() {
    if (!ready || busy) return;
    setBusy(true); setError("");
    try { await onDelete(); } // this screen is gone after that
    catch (e) {
      const why = whyFailed(e);
      setError(why === "check your connection and try again" ? "Check your connection and try again." : why);
      setBusy(false);
    }
  }
  return (
    <Sheet title="Delete Account" sticky={busy} onClose={busy ? () => {} : onClose} footer={
      <button onClick={go} disabled={!ready || busy} style={{ width: "100%", border: "none", borderRadius: 14, minHeight: 54, fontSize: 16, fontWeight: 700, color: "#fff", background: ready ? "#dc2626" : "#f3b4b4" }}>{busy ? "Deleting..." : "Delete My Account"}</button>
    }>
      <div style={{ fontSize: 16, fontWeight: 700, color: INK, textWrap: "balance" }}>This deletes {handle ? "@" + handle : "your account"} for good.</div>
      <div style={{ background: "#fef2f2", borderRadius: 14, padding: "6px 16px", margin: "14px 0" }}>
        {GONE.map((t, i) => (
          <div key={t} style={{ display: "flex", alignItems: "center", gap: 11, minHeight: 42, fontSize: 15, fontWeight: 600, color: "#991b1b", borderTop: i ? "1px solid #fde2e2" : "none" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2.6" strokeLinecap="round" style={{ flexShrink: 0 }}><path d="M6 6l12 12M18 6L6 18" /></svg>{t}
          </div>
        ))}
      </div>
      <p style={{ fontSize: 14, color: MUTED, lineHeight: 1.45, margin: "0 0 16px", textWrap: "balance" }}>
        {waiting ? "Workouts that haven't synced are deleted too. " : ""}{hasHealth ? "Anything saved to Apple Health or Photos stays there." : "Pictures you saved or shared elsewhere stay there."}
      </p>
      <label style={{ display: "block" }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: INK, marginBottom: 8 }}>Type Delete to confirm</span>
        <input value={typed} onChange={(e) => { setTyped(e.target.value); setError(""); }} disabled={busy} autoCapitalize="words" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder="Delete" style={fieldStyle} />
      </label>
      {error && <div role="alert" style={{ marginTop: 12, fontSize: 14, fontWeight: 600, color: "#dc2626", textWrap: "balance" }}>{error}</div>}
    </Sheet>
  );
}
