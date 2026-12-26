// The stats drawn on top of a shared photo. Each look draws in white with a shadow or on a dark
// panel, so it stays readable on any photo. Sizes are in pixels of a 1080 wide image.
import { haversine } from "./runTracker";

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif";
const SOFT = "rgba(255,255,255,.78)", GOLD = "#ffd257", ORANGE = "#ff8a3c";
export const HIDE_M = 200; // how much of each end of a route is never drawn

/** The reverse of encodePolyline. */
export function decodePolyline(str) {
  const out = []; let i = 0, lat = 0, lon = 0;
  const next = () => { let r = 0, s = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << s; s += 5; } while (b >= 0x20 && i < str.length); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < str.length) { lat += next(); lon += next(); out.push({ lat: lat / 1e5, lon: lon / 1e5 }); }
  return out;
}

/**
 * The route without its first and last stretch, so a shared picture doesn't show where someone lives.
 * Anything within HIDE_M of the start or finish is dropped, even mid-run. Null when too little is left.
 */
export function safeRoute(points) {
  if (!points || points.length < 2) return null;
  const a = points[0], z = points[points.length - 1];
  const kept = points.map((p) => (haversine(a, p) > HIDE_M && haversine(z, p) > HIDE_M ? p : null));
  const out = []; let gap = false, len = 0;
  for (const p of kept) {
    if (!p) { gap = true; continue; }
    const brk = gap || !out.length;
    if (!brk) len += haversine(out[out.length - 1], p);
    out.push({ lat: p.lat, lon: p.lon, brk }); gap = false;
  }
  return len >= 400 ? out : null;
}

export const LOOKS = [
  { id: "stats", label: "Stats" },
  { id: "bold", label: "Big Number" },
  { id: "line", label: "Simple" },
  { id: "full", label: "Full Details", when: (d) => d.lines.length > 0 },
  { id: "record", label: "New Record", when: (d) => !!d.record },
  { id: "route", label: "Route", when: (d) => !!d.route },
];
export function looksFor(d) { return LOOKS.filter((l) => !l.when || l.when(d)); }

/** Draws one look on its own see-through canvas. d: { title, sub, handle, stats: [{v,l}], lines: [{l,r}], record, route }. */
export function drawWidget(look, d, logo, density = 2) {
  const W = 860;
  const c = document.createElement("canvas");
  let ctx = c.getContext("2d");
  const font = (size, weight) => { ctx.font = weight + " " + size + "px " + FONT; };
  // Shrinks, then cuts with dots, so long names never leave the picture.
  const text = (s, x, y, size, weight, color, align, max) => {
    let str = String(s), z = size;
    font(z, weight);
    if (max) { while (ctx.measureText(str).width > max && z > size * 0.6) font(--z, weight); while (ctx.measureText(str).width > max && str.length > 2) str = str.slice(0, -2).trimEnd() + "…"; }
    ctx.fillStyle = color || "#fff"; ctx.textAlign = align || "left"; ctx.fillText(str, x, y);
    return ctx.measureText(str).width;
  };
  const box = (x, y, w, h, r, fill) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); ctx.fillStyle = fill; ctx.fill(); };
  const start = (h) => { c.width = W * density; c.height = h * density; ctx = c.getContext("2d"); ctx.scale(density, density); };
  const shade = () => { ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 22 * density; ctx.shadowOffsetY = 2 * density; };
  const panel = (h) => { start(h); box(0, 0, W, h, 48, "rgba(9,16,32,.8)"); };
  const brand = (x, y, center) => {
    font(30, "800"); const w = ctx.measureText("ForwardFit").width + (logo ? 52 : 0); const at = center ? x - w / 2 : x;
    if (logo) { ctx.save(); ctx.shadowColor = "transparent"; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(at, y - 31, 40, 40, 10); else ctx.rect(at, y - 31, 40, 40); ctx.clip(); ctx.drawImage(logo, at, y - 31, 40, 40); ctx.restore(); }
    text("ForwardFit", at + (logo ? 52 : 0), y, 30, "800", "#fff");
  };
  const stats = (y, big) => { const s = d.stats.slice(0, 3), w = (W - 96) / s.length; s.forEach((x, i) => { text(x.v, 48 + w * i, y, big, "800", "#fff", "left", w - 24); text(x.l, 48 + w * i, y + 44, 30, "600", SOFT, "left", w - 24); }); };
  const head = (y) => { text(d.title, 48, y, 62, "800", "#fff", "left", W - 96); text(d.sub, 48, y + 48, 31, "500", SOFT, "left", W - 96); };
  const foot = (y) => { brand(48, y); if (d.handle) text("@" + d.handle, W - 48, y, 30, "600", SOFT, "right", 400); };

  if (look === "bold") {
    start(470); shade(); const s = d.stats[0];
    text(s.v, W / 2, 210, 230, "800", "#fff", "center", W - 40); text(s.l, W / 2, 272, 44, "700", "#fff", "center");
    text(d.title, W / 2, 356, 54, "800", "#fff", "center", W - 60); brand(W / 2, 430, true);
  } else if (look === "line") {
    start(170); shade();
    text(d.title, 30, 66, 58, "800", "#fff", "left", W - 60);
    text(d.stats.slice(0, 3).map((x) => x.v + " " + x.l.toLowerCase()).join("  ·  "), 30, 124, 38, "600", "#fff", "left", W - 60);
  } else if (look === "full") {
    const rows = d.lines.slice(0, 5); const h = 400 + rows.length * 62; panel(h); head(96); stats(236, 70);
    rows.forEach((r, i) => { const y = 356 + i * 62; ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fillRect(48, y - 44, W - 96, 1.5); text(r.l, 48, y, 36, "600", "#fff", "left", 540); text(r.r, W - 48, y, 36, "700", "#fff", "right", 210); });
    foot(h - 42);
  } else if (look === "record") {
    panel(440); box(48, 48, 262, 62, 31, GOLD); text("New Record", 179, 91, 34, "800", "#3b2a00", "center");
    text(d.record.v, 48, 238, 116, "800", GOLD, "left", W - 96); text(d.record.l, 48, 304, 48, "700", "#fff", "left", W - 96); foot(398);
  } else if (look === "route") {
    start(860); shade(); const k = Math.cos(d.route[0].lat * Math.PI / 180); const xs = d.route.map((p) => p.lon * k), ys = d.route.map((p) => p.lat);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const s = Math.min((W - 80) / Math.max(x1 - x0, 1e-4), 560 / Math.max(y1 - y0, 1e-4));
    ctx.beginPath(); d.route.forEach((p, i) => { const x = W / 2 + (xs[i] - (x0 + x1) / 2) * s, y = 310 - (ys[i] - (y0 + y1) / 2) * s; if (p.brk) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.lineWidth = 14; ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = ORANGE; ctx.stroke();
    stats(718, 74); brand(48, 830);
  } else { panel(384); head(96); stats(248, 80); foot(344); }
  return { canvas: c, w: W, h: c.height / density, open: ["bold", "line", "route"].includes(look) }; // open: no panel behind it
}
