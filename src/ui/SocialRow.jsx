// Buttons that open Instagram, Messages and so on with the picture ready. Nothing shows when there are none.
import { useEffect, useState } from "react";
import { socialTargets, sendTo } from "../services/social";
import { BORDER } from "./theme";

/** getParts(): the pictures, see sendTo(). dark: on the photo editor. */
export default function SocialRow(props) {
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(null);
  useEffect(() => { let on = true; socialTargets().then((l) => { if (on) setList(l); }); return () => { on = false; }; }, []);
  if (!list.length) return null;
  async function go(id) {
    if (busy) return;
    setBusy(id);
    try { await sendTo(id, await props.getParts()); }
    catch (e) {
      console.warn("social", e);
      props.flash(e && e.code === "denied" ? "Turn on Photos in iPhone Settings" : "Couldn't open it. Try Share instead.", "err");
    }
    setBusy(null);
  }
  const look = props.dark ? { background: "rgba(255,255,255,.14)", color: "#fff", border: "none" } : { background: "#fff", color: "#1a2332", border: "1px solid " + BORDER };
  return (
    <div style={Object.assign({ display: "grid", gridTemplateColumns: "repeat(" + (list.length === 4 ? 2 : list.length) + ",1fr)", gap: 8, flexShrink: 0 }, props.style)}>
      {list.map(([id, label]) => <button key={id} disabled={!!busy} onClick={() => go(id)} style={Object.assign({ borderRadius: 12, minHeight: 48, padding: "0 6px", fontSize: 14.5, fontWeight: 700, whiteSpace: "nowrap" }, look)}>{busy === id ? "Opening..." : label}</button>)}
    </div>
  );
}
