import { useEffect, useRef } from "react";
import { fieldStyle, overlay, sheet, sheetHead, xBtn, shadowSm, BORDER } from "./theme";
import { useScrollLock } from "./confirm";

export const ACCENT = "#1a73e8";
export const INK = "#1a2332";
export const MUTED = "#6b7280";
export const FAINT = "#9ca3af";

// ─── Small UI pieces ───
export const h2 = { fontSize: 17, fontWeight: 700, margin: 0, color: INK, textWrap: "balance" };
export const body = { fontSize: 14, color: MUTED, lineHeight: 1.5, margin: 0, textWrap: "balance" };
export const ghostBtn = { width: "100%", background: "#fff", color: "#374151", border: "1px solid " + BORDER, borderRadius: 14, padding: "14px", fontSize: 15, fontWeight: 700, minHeight: 50 };

export function Spinner() {
  return <div style={{ width: 26, height: 26, border: "3px solid #eaeef3", borderTopColor: ACCENT, borderRadius: "50%", animation: "spin .7s linear infinite", margin: "0 auto" }} />;
}

export function Choice(props) {
  const on = props.selected;
  return (
    <button type="button" onClick={props.onClick} style={{ width: "100%", textAlign: props.center ? "center" : "left", background: on ? "#f0f5ff" : "#fff", border: "1.5px solid " + (on ? ACCENT : BORDER), borderRadius: 14, padding: props.compact ? "12px 10px" : "14px 16px", minHeight: props.compact ? 46 : 56, boxShadow: on ? "0 0 0 3px rgba(26,115,232,.12)" : shadowSm, color: INK }}>
      <div style={{ fontSize: 15, fontWeight: 700, color: on ? ACCENT : INK, textWrap: "balance" }}>{props.label}</div>
      {props.sub && <div style={{ fontSize: 13, color: MUTED, marginTop: 3, lineHeight: 1.4, textWrap: "balance" }}>{props.sub}</div>}
    </button>
  );
}

export function Grid(props) {
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(" + (props.cols || 2) + ",minmax(0,1fr))", gap: props.gap || 10 }}>{props.children}</div>;
}

export function NumField(props) {
  return (
    <label style={{ display: "block", minWidth: 0 }}>
      {props.label && <div style={{ fontSize: 12, fontWeight: 600, color: FAINT, marginBottom: 6 }}>{props.label}</div>}
      <div style={{ position: "relative" }}>
        <input type="number" inputMode={props.decimal ? "decimal" : "numeric"} min="0" step={props.decimal ? "0.01" : "1"} value={props.value} placeholder={props.placeholder} onChange={(e) => props.onChange(e.target.value)} style={Object.assign({}, fieldStyle, { padding: props.suffix ? "14px 44px 14px 14px" : "14px", fontWeight: 600, fontVariantNumeric: "tabular-nums" })} />
        {props.suffix && <span style={{ position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)", color: FAINT, fontSize: 14, fontWeight: 600, pointerEvents: "none" }}>{props.suffix}</span>}
      </div>
    </label>
  );
}

export function TimeFields(props) {
  const v = props.value;
  const set = (k) => (x) => props.onChange(Object.assign({}, v, { [k]: x }));
  return (
    <Grid cols={props.hours ? 3 : 2} gap={8}>
      {props.hours && <NumField label="Hours" value={v.h} onChange={set("h")} placeholder="0" />}
      <NumField label="Minutes" value={v.m} onChange={set("m")} placeholder="0" />
      <NumField label="Seconds" value={v.s} onChange={set("s")} placeholder="00" />
    </Grid>
  );
}

export function Sheet(props) {
  const bodyRef = useRef(null);
  useScrollLock(true);
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0; }, [props.scrollKey]);
  return (
    <div style={Object.assign({}, overlay, { alignItems: "flex-end", padding: 0 })} onClick={props.sticky ? undefined : props.onClose}>
      <div onClick={(e) => e.stopPropagation()} style={Object.assign({}, sheet, { borderRadius: "22px 22px 0 0", maxWidth: 520, maxHeight: "calc(var(--vv-h, 100dvh) - 24px - env(safe-area-inset-top))", paddingBottom: "max(20px, env(safe-area-inset-bottom))", animation: "slideUp .28s cubic-bezier(.22,1,.36,1)" })}>
        <div style={sheetHead}>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{props.title}</h2>
          <button onClick={props.onClose} style={xBtn} aria-label="Close">✕</button>
        </div>
        <div ref={bodyRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch", margin: "0 -4px", padding: "0 4px" }}>{props.children}</div>
        {props.footer && <div style={{ paddingTop: 12 }}>{props.footer}</div>}
      </div>
    </div>
  );
}


export function Toggle(props) {
  const on = props.on;
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => props.onChange(!on)} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, background: "none", border: "none", borderBottom: "1px solid #f3f4f6", padding: "13px 0", minHeight: 56, textAlign: "left", color: INK }}>
      <span style={{ minWidth: 0 }}><span style={{ display: "block", fontSize: 15, fontWeight: 700 }}>{props.label}</span>{props.sub && <span style={{ display: "block", fontSize: 13, color: MUTED, marginTop: 2, lineHeight: 1.4, textWrap: "balance" }}>{props.sub}</span>}</span>
      <span style={{ width: 50, height: 30, borderRadius: 15, background: on ? ACCENT : "#e3e8ef", position: "relative", flexShrink: 0, transition: "background .2s" }}><span style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 24, height: 24, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.2)", transition: "left .25s cubic-bezier(.22,1,.36,1)" }} /></span>
    </button>
  );
}
