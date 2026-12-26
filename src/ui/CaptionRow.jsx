// The caption for a post to friends, with a button to add a photo to it.
import { fieldStyle } from "./theme";

export default function CaptionRow({ value, onChange, onPhoto }) {
  return (
    <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
      <input value={value} onChange={(e) => onChange(e.target.value.slice(0, 500))} placeholder="Caption for friends" aria-label="Caption" style={Object.assign({}, fieldStyle, { padding: "12px 14px", flex: 1, minWidth: 0 })} />
      <button onClick={onPhoto} aria-label="Add a Photo" style={{ width: 50, flexShrink: 0, background: "#f0f5ff", color: "#1a73e8", border: "1px solid #dbe9fd", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>
      </button>
    </div>
  );
}
