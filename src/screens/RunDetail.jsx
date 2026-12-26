// One saved run: map, stats, splits, and pace and elevation charts.
import { useState, useMemo } from "react";
import RouteMap from "../ui/RouteMap";
import { Grid, Sheet, ghostBtn, INK, MUTED, FAINT, ACCENT, h2, body } from "../ui/form";
import { useScrollLock } from "../ui/confirm";
import { decodePolyline } from "../lib/shareWidget";
import { formatClock, formatPace, KM_PER_MI } from "../lib/running";

const FT = 3.28084;

/** Every split, plus the bit left over at the end. */
export function splitRows(run) {
  const sp = run.splits;
  if (!sp || !sp.unit_m || !Array.isArray(sp.seconds)) return [];
  const rows = sp.seconds.map((s, i) => ({ label: String(i + 1), s, paceS: s }));
  const rest = Number(sp.distance_m || run.distance_m) - sp.seconds.length * sp.unit_m;
  const restS = Number(sp.moving_s || run.duration_s) - sp.seconds.reduce((a, b) => a + b, 0);
  // Under 50 m says more about GPS than about the runner.
  if (rows.length && rest >= 50 && restS > 0) rows.push({ label: (rest / sp.unit_m).toFixed(2), s: restS, paceS: restS / (rest / sp.unit_m) });
  return rows;
}

function Area(props) {
  const { d, v, color, flip, format, unitM } = props;
  const W = 320, H = 96;
  const ok = v.filter((x) => x != null);
  let lo = Math.min(...ok), hi = Math.max(...ok);
  const room = Math.max(hi - lo, props.span); // so a flat run looks flat
  const mid = (lo + hi) / 2; const a = mid - room * 0.6, b = mid + room * 0.6;
  const x = (i) => (d[i] / d[d.length - 1]) * W;
  const y = (n) => { const f = (n - a) / (b - a); return (flip ? f : 1 - f) * (H - 8) + 4; };
  let line = "", first = null, end = 0;
  v.forEach((n, i) => { if (n == null) return; if (first == null) first = i; end = i; line += (line ? "L" : "M") + x(i).toFixed(1) + " " + y(n).toFixed(1); });
  return (
    <div style={{ background: "#f7f9fc", borderRadius: 16, padding: "14px 16px 10px", marginTop: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
        <span style={{ fontSize: 14, fontWeight: 700 }}>{props.title}</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: MUTED, fontVariantNumeric: "tabular-nums" }}>{flip ? format(hi) + " to " + format(lo) : format(lo) + " to " + format(hi)}</span>
      </div>
      <svg viewBox={"0 0 " + W + " " + H} preserveAspectRatio="none" style={{ width: "100%", height: 96, display: "block" }} aria-label={props.title + " chart"}>
        <path d={line + "L" + x(end).toFixed(1) + " " + H + "L" + x(first).toFixed(1) + " " + H + "Z"} fill={color} opacity=".14" />
        <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: FAINT, fontWeight: 600, marginTop: 4 }}><span>Start</span><span>{(d[d.length - 1] / unitM).toFixed(1)} {unitM > 1200 ? "mi" : "km"}</span></div>
    </div>
  );
}

function FullMap(props) {
  useScrollLock(true);
  return (
    <div role="dialog" aria-label="Route map" style={{ position: "fixed", inset: 0, zIndex: 220, background: "#eef2f7" }}>
      <RouteMap snap points={props.points} style={{ position: "absolute", inset: 0 }} />
      <button onClick={props.onClose} aria-label="Close map" style={{ position: "absolute", top: "calc(12px + env(safe-area-inset-top))", left: 16, width: 44, height: 44, borderRadius: "50%", border: "none", background: "#fff", color: INK, fontSize: 17, boxShadow: "0 2px 8px rgba(0,0,0,.25)" }}>✕</button>
    </div>
  );
}

export default function RunDetail(props) {
  const { run, units } = props;
  const [big, setBig] = useState(false);
  const points = useMemo(() => (run.route ? decodePolyline(run.route) : null), [run.route]);
  const m = Number(run.distance_m), s = Number(run.duration_s), mi = units === "mi";
  const rows = splitRows(run), profile = run.splits && run.splits.profile;
  const unitM = run.splits && run.splits.unit_m, splitMi = unitM > 1200;
  const fast = rows.length ? Math.min(...rows.map((r) => r.paceS)) : 0, slow = rows.length ? Math.max(...rows.map((r) => r.paceS)) : 0;
  const range = Math.max(slow - fast, 40); // so a few seconds never looks like a big difference
  const height = (x) => (mi ? Math.round(x * FT) + " ft" : Math.round(x) + " m");
  const stats = [
    ["Distance", (mi ? m / 1000 / KM_PER_MI : m / 1000).toFixed(2) + " " + units],
    ["Time", formatClock(s)],
    ["Pace", formatPace(s / (m / 1000), units)],
    run.elevation_gain_m != null && ["Climb", height(Number(run.elevation_gain_m))],
    run.avg_hr != null && ["Average Heart Rate", Math.round(Number(run.avg_hr)) + " bpm"],
    run.rpe != null && ["Effort", Number(run.rpe) + " of 10"],
    run.splits && run.splits.elapsed_s > s + 30 && ["Total Time Out", formatClock(run.splits.elapsed_s)],
  ].filter(Boolean);
  return (
    <Sheet title={props.title} onClose={props.onClose} footer={<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}><button onClick={props.onDelete} style={Object.assign({}, ghostBtn, { color: "#dc2626" })}>Delete Run</button><button onClick={props.onShare} style={Object.assign({}, ghostBtn, { background: ACCENT, color: "#fff", borderColor: ACCENT })}>Share Run</button></div>}>
      {points && points.length > 1 && (
        <button onClick={() => setBig(true)} aria-label="Open map" style={{ display: "block", width: "100%", padding: 0, border: "none", borderRadius: 18, overflow: "hidden", marginBottom: 12 }}>
          <RouteMap snap points={points} still style={{ height: 230 }} />
        </button>
      )}
      {big && <FullMap points={points} onClose={() => setBig(false)} />}
      <Grid>
        {stats.map(([l, v], i) => (
          <div key={l} style={{ background: "#f7f9fc", borderRadius: 14, padding: "12px 16px", gridColumn: stats.length % 2 && i === stats.length - 1 ? "1 / -1" : undefined }}>
            <div style={{ fontSize: 12, color: FAINT, fontWeight: 600 }}>{l}</div>
            <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.01em", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{v}</div>
          </div>
        ))}
      </Grid>
      {rows.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <div style={Object.assign({}, h2, { fontSize: 17, marginBottom: 6 })}>{splitMi ? "Mile Splits" : "Km Splits"}</div>
          {rows.map((r, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "5px 0" }}>
              <span style={{ width: 34, fontSize: 14, fontWeight: 700, color: MUTED, fontVariantNumeric: "tabular-nums" }}>{r.label}</span>
              <span style={{ flex: 1 }}><span style={{ display: "block", height: 22, borderRadius: 7, width: 100 - ((r.paceS - fast) / range) * 55 + "%", background: r.paceS === fast && rows.length > 1 ? "#f97316" : "#fed7aa" }} /></span>
              <span style={{ width: 58, textAlign: "right", fontSize: 15, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{formatClock(Math.round(r.paceS))}</span>
            </div>
          ))}
          <div style={{ fontSize: 12.5, color: FAINT, marginTop: 4 }}>Pace for each {splitMi ? "mile" : "km"}. Longer bars are faster.</div>
        </div>
      )}
      {profile && (
        <div style={{ marginTop: 16 }}>
          <Area title="Pace" d={profile.d} v={profile.pace} flip span={60} color="#f97316" unitM={unitM} format={(x) => formatPace(x, units).split(" ")[0]} />
          {profile.alt && <Area title="Elevation" d={profile.d} v={profile.alt} span={20} color="#16a34a" unitM={unitM} format={height} />}
        </div>
      )}
      {run.device && <p style={Object.assign({}, body, { marginTop: 16, fontSize: 13, color: FAINT })}>Recorded by {run.device}</p>}
      {run.notes && <p style={Object.assign({}, body, { marginTop: 16, color: "#374151", whiteSpace: "pre-wrap" })}>{run.notes}</p>}
    </Sheet>
  );
}
