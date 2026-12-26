// The top of the Run tab: today's run, this week, and the goal in one line.
import { cardStyle, shadowPrimary } from "../ui/theme";
import { INK, MUTED, FAINT } from "../ui/form";

const GLOW = "0 2px 6px rgba(234,88,12,.25), 0 12px 28px rgba(234,88,12,.22)";

/** props: eyebrow, title, big, sub, action, onAction, second: [[label, fn]], onOpen */
export function RunHero(props) {
  const words = (
    <>
      <span style={{ display: "block", fontSize: 14, fontWeight: 700, opacity: 0.9 }}>{props.eyebrow}</span>
      <span style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginTop: 4 }}>
        <span style={{ fontSize: 32, fontWeight: 800, letterSpacing: "-.03em", lineHeight: 1.08, textWrap: "balance" }}>{props.title}</span>
        {props.big && <span style={{ fontSize: 32, fontWeight: 800, letterSpacing: "-.03em", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{props.big}</span>}
      </span>
      {props.sub && <span style={{ display: "block", fontSize: 14.5, fontWeight: 500, opacity: 0.94, marginTop: 7, lineHeight: 1.4, textWrap: "balance" }}>{props.sub}</span>}
    </>
  );
  const flat = { display: "block", width: "100%", textAlign: "left", background: "none", border: "none", padding: 0, color: "#fff", position: "relative" };
  return (
    <div style={{ position: "relative", overflow: "hidden", background: "linear-gradient(140deg,#f97316,#c2410c)", color: "#fff", borderRadius: 26, padding: "22px 20px 18px", marginBottom: 12, boxShadow: GLOW }}>
      <svg aria-hidden="true" viewBox="0 0 390 230" preserveAspectRatio="xMaxYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.16 }}>
        <path d="M400 18C330 8 300 44 318 82s-28 52-66 46-70 22-58 58 60 34 92 18 74-8 120 30" fill="none" stroke="#fff" strokeWidth="13" strokeLinecap="round" />
      </svg>
      {props.onOpen ? <button onClick={props.onOpen} aria-label={"Details for " + props.title} style={flat}>{words}</button> : <div style={flat}>{words}</div>}
      <button onClick={props.onAction} style={{ position: "relative", width: "100%", background: "#fff", color: "#c2410c", border: "none", borderRadius: 16, minHeight: 58, marginTop: 20, fontSize: 18, fontWeight: 800, boxShadow: "0 4px 14px rgba(124,45,18,.2)" }}>{props.action}</button>
      {props.second.length > 0 && (
        <div style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(" + props.second.length + ",minmax(0,1fr))", gap: 8, marginTop: 8 }}>
          {props.second.map(([label, fn]) => <button key={label} onClick={fn} style={{ background: "rgba(255,255,255,.2)", color: "#fff", border: "none", borderRadius: 14, minHeight: 48, padding: "0 6px", fontSize: 15, fontWeight: 700, whiteSpace: "nowrap" }}>{label}</button>)}
        </div>
      )}
    </div>
  );
}

/**
 * days: 7 of { key, name, label, state: "done" | "today" | "planned" | "missed" | "rest", onOpen? }.
 * total and planned are already in the person's units.
 */
export function WeekStrip(props) {
  const { days, total, planned, unit } = props;
  const share = planned > 0 ? Math.min(1, total / planned) : 0;
  return (
    <div style={Object.assign({}, cardStyle, { padding: "18px 16px 16px", borderRadius: 22 })}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <span style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-.03em", fontVariantNumeric: "tabular-nums" }}>{total.toFixed(1)} <span style={{ fontSize: 15, fontWeight: 700, color: MUTED, letterSpacing: 0 }}>{planned > 0 ? "of " + planned.toFixed(1) + " " + unit : unit}</span></span>
        <span style={{ fontSize: 13.5, fontWeight: 700, color: FAINT }}>{props.title}</span>
      </div>
      {planned > 0 && <div style={{ height: 8, borderRadius: 4, background: "#fff1e6", marginTop: 10, overflow: "hidden" }}><div style={{ width: share * 100 + "%", height: "100%", borderRadius: 4, background: "linear-gradient(90deg,#fb923c,#ea580c)" }} /></div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", marginTop: 16 }}>
        {days.map((d) => {
          const done = d.state === "done", today = d.today;
          return (
            <button key={d.key} disabled={!d.onOpen} onClick={d.onOpen} aria-label={d.name + ", " + (done ? "done" : d.label ? d.label + " " + unit : "rest")} style={{ background: "none", border: "none", padding: "2px 0", minHeight: 62, color: INK, opacity: 1 }}>
              <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: today ? "#c2410c" : FAINT }}>{d.name.slice(0, 1)}</span>
              <span style={{ width: "min(38px, 88%)", aspectRatio: "1", borderRadius: "50%", margin: "6px auto 0", display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", fontSize: 13.5, fontWeight: 800, fontVariantNumeric: "tabular-nums", background: done ? "#ea580c" : d.state === "planned" ? "#fff1e6" : "transparent", color: done ? "#fff" : d.state === "planned" ? "#c2410c" : "#c3cad5", border: today && !done ? "2px solid #ea580c" : d.state === "missed" ? "2px dashed #e3e8ef" : "none" }}>
                {done ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg> : d.label || "·"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The goal in one row, in the app's blue. */
export function GoalStrip(props) {
  return (
    <button onClick={props.onOpen} style={{ width: "100%", display: "block", textAlign: "left", background: "linear-gradient(140deg,#1a73e8,#0c47b7)", color: "#fff", border: "none", borderRadius: 22, padding: "17px 18px", marginBottom: 12, boxShadow: shadowPrimary }}>
      <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 13, fontWeight: 600, opacity: 0.86 }}>{props.label}</span>
          <span style={{ display: "block", fontSize: 25, fontWeight: 800, letterSpacing: "-.02em", marginTop: 2, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{props.value}</span>
        </span>
        <span style={{ textAlign: "right", flexShrink: 0 }}>
          <span style={{ display: "block", fontSize: 13, fontWeight: 600, opacity: 0.86 }}>{props.sideLabel}</span>
          <span style={{ display: "block", fontSize: 16, fontWeight: 800, marginTop: 6, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{props.side}</span>
        </span>
      </span>
      <span style={{ display: "block", height: 6, borderRadius: 3, background: "rgba(255,255,255,.22)", marginTop: 14, overflow: "hidden" }}><span style={{ display: "block", width: Math.round(props.share * 100) + "%", height: "100%", borderRadius: 3, background: "#fff" }} /></span>
    </button>
  );
}
