// The stats drawn on top of a shared photo, like a widget. Each look is on its own card, or white with a
// shadow, so it stays readable on any photo. Sizes are in pixels of a 1080 wide image.
import { haversine } from "./runTracker";

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif";
const ROUND = "ui-rounded, 'SF Pro Rounded', " + FONT; // Apple's rounded numbers, as on the Fitness rings
const GOLD = "#ffcf4a";
// Runs are orange and lifting is blue, as in the rest of the app.
export const accentOf = (d) => (d.kind === "run" ? { main: "#ff7a2f", deep: "#f2540d", text: "#ff9a5c" } : { main: "#2f86ff", deep: "#0f5fe0", text: "#6fb0ff" });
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

const some = (d) => d.lines.length > 0;
export const LOOKS = [
  { id: "stats", label: "Dark Card" },
  { id: "light", label: "Light Card" },
  { id: "full", label: "Every Lift", when: some },
  { id: "route", label: "Route", when: (d) => !!d.route },
  { id: "record", label: "New Record", when: (d) => !!d.record },
  { id: "bold", label: "Big Number" },
  { id: "stack", label: "Stacked", when: (d) => d.stats.length > 1 },
  { id: "line", label: "Small Strip" },
];
export function looksFor(d) { return LOOKS.filter((l) => !l.when || l.when(d)); }
/** The one to start with when they haven't picked before. */
export const firstLook = (d) => (d.record ? "record" : d.route ? "route" : some(d) ? "full" : "stats");

// 24 by 24 line drawings: a dumbbell and a running shoe.
const ICONS = {
  lift: "M3 9.5v5M6 7v10M18 7v10M21 9.5v5M6 12h12",
  run: "M3 17.5h15.5a2.5 2.5 0 0 0 2.5-2.5c0-1.6-1.2-2.4-2.8-2.8-2.4-.6-4.2-2.2-5.2-5.2L9.5 8.5C8 9.5 5.5 9.5 4 7.5 3 9.5 3 12 3 17.5zM11 11l2-1M13 13.2l2-1",
};

/**
 * Draws one look on its own see-through canvas.
 * d: { kind: "run"|"lift", title, sub, note, handle, stats: [{v,l}], lines: [{l,r}], record: {v,l}, route }.
 * stats[0] is the big one. Returns { canvas, w, h, open }, where open means there's no card behind it.
 */
export function drawWidget(look, d, logo, density = 2) {
  const W = look === "line" ? 900 : 860, P = 56;
  const c = document.createElement("canvas");
  let ctx = c.getContext("2d"), shaded = false;
  const A = accentOf(d);
  const light = look === "light";
  const INK = light ? "#101828" : "#fff", SOFT = light ? "#667085" : "rgba(255,255,255,.72)", RULE = light ? "rgba(16,24,40,.09)" : "rgba(255,255,255,.14)";
  const font = (size, weight, round) => { ctx.font = weight + " " + size + "px " + (round ? ROUND : FONT); };
  // Shrinks, then cuts with dots, so long names never leave the picture.
  const text = (str0, x, y, size, weight, color, o = {}) => {
    let str = String(str0), z = size;
    font(z, weight, o.round);
    if (o.max) { while (ctx.measureText(str).width > o.max && z > size * 0.6) font(--z, weight, o.round); while (ctx.measureText(str).width > o.max && str.length > 2) str = str.slice(0, -2).trimEnd() + "…"; }
    ctx.fillStyle = color || INK; ctx.textAlign = o.align || "left"; ctx.fillText(str, x, y);
    if (shaded) ctx.fillText(str, x, y); // a second pass, so white text holds up on a white wall
    return ctx.measureText(str).width;
  };
  const path = (x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
  const start = (h) => { c.width = W * density; c.height = h * density; ctx = c.getContext("2d"); ctx.scale(density, density); };
  const shade = () => { shaded = true; ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 24 * density; ctx.shadowOffsetY = 3 * density; };
  const flat = (fn) => { ctx.save(); ctx.shadowColor = "transparent"; fn(); ctx.restore(); };
  // Dark cards are lit from the top like glass, with a thin bright edge.
  const panel = (h, r = 64) => {
    start(h); path(0, 0, W, h, r);
    if (light) ctx.fillStyle = "rgba(255,255,255,.96)";
    else { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(27,35,53,.95)"); g.addColorStop(1, "rgba(10,15,27,.95)"); ctx.fillStyle = g; }
    ctx.fill();
    path(1.5, 1.5, W - 3, h - 3, r - 1.5); ctx.lineWidth = 3; ctx.strokeStyle = light ? "rgba(255,255,255,1)" : "rgba(255,255,255,.13)"; ctx.stroke();
  };
  const tile = (x, y, z, fill) => flat(() => {
    const g = ctx.createLinearGradient(x, y, x, y + z); g.addColorStop(0, fill ? fill[0] : A.main); g.addColorStop(1, fill ? fill[1] : A.deep);
    path(x, y, z, z, z * 0.3); ctx.fillStyle = g; ctx.fill();
    const k = (z * 0.6) / 24; ctx.translate(x + z * 0.2, y + z * 0.2); ctx.scale(k, k);
    ctx.lineWidth = 2.2; ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = fill ? "#3b2a00" : "#fff"; ctx.stroke(new Path2D(ICONS[d.kind] || ICONS.lift));
  });
  const brandW = (z) => { font(z, "700"); return ctx.measureText("ForwardFit").width + (logo ? z * 1.55 : 0); };
  const brand = (x, y, z = 28, color = INK) => {
    if (logo) { const b = z * 1.25; flat(() => { path(x, y - z * 0.98, b, b, b * 0.25); ctx.clip(); ctx.drawImage(logo, x, y - z * 0.98, b, b); }); }
    text("ForwardFit", x + (logo ? z * 1.55 : 0), y, z, "700", color);
  };
  const rule = (y) => { ctx.fillStyle = RULE; ctx.fillRect(P, y, W - P * 2, 2); };
  const head = (fill) => {
    tile(P, P, 92, fill);
    text(d.title, P + 116, P + 42, 44, "700", INK, { max: W - P * 2 - 116 });
    text(d.sub, P + 116, P + 82, 29, "500", SOFT, { max: W - P * 2 - 116 });
  };
  // The place goes under the header, on the cards only. Returns how much lower everything else starts.
  const note = () => { if (!d.note) return 0; text(d.note, P, P + 142, 29, "600", INK, { max: W - P * 2 }); return 46; };
  const foot = (y) => { brand(P, y); if (d.handle) text("@" + d.handle, W - P, y, 28, "500", SOFT, { align: "right", max: 400 }); };
  // A big number with its unit sitting on the same line, both kept inside the width.
  const hero = (s, x, y, size, max, unit) => {
    const u = size * 0.3; font(u, "700", true); const uw = ctx.measureText(s.l).width;
    const w = text(s.v, x, y, size, "700", INK, { round: true, max: max - uw - 20 });
    text(s.l, x + w + 18, y, u, "700", unit || (light ? A.deep : A.text), { round: true });
  };
  const row = (list, y, size) => {
    const need = list.map((x) => { font(size, "700", true); const v = ctx.measureText(x.v).width; font(28, "500"); return Math.max(v, ctx.measureText(x.l).width); });
    const spare = Math.max(16, (W - P * 2 - need.reduce((a, b) => a + b, 0)) / list.length); let x0 = P; // wider numbers get more room
    list.forEach((x, i) => { text(x.v, x0, y, size, "700", INK, { round: true, max: W - P - x0 }); text(x.l, x0, y + 42, 28, "500", SOFT, { max: W - P - x0 }); x0 += need[i] + spare; });
  };
  const [first, ...rest] = d.stats, more = rest.slice(0, 2);

  if (look === "bold") {
    start(500); shade();
    font(260, "800", true);
    text(first.v, W / 2, 226, 260, "800", "#fff", { align: "center", round: true, max: W - 40 });
    text(first.l, W / 2, 316, 54, "700", "#fff", { align: "center", round: true });
    text(d.title + "  ·  " + d.sub, W / 2, 386, 34, "600", "#fff", { align: "center", max: W - 60 });
    brand(W / 2 - brandW(32) / 2, 458, 32);
  } else if (look === "line") {
    panel(176, 88);
    tile(42, 42, 92);
    text(d.title, 162, 80, 38, "700", INK, { max: W - 162 - 60 });
    text(d.stats.slice(0, 3).map((x) => (x.l === "Time" ? x.v : x.v + " " + x.l.toLowerCase())).join("  ·  "), 162, 126, 32, "600", SOFT, { round: true, max: W - 162 - 60 });
  } else if (look === "stack") {
    const list = d.stats.slice(0, 3), h = 60 + list.length * 176 + 12; start(h); shade();
    list.forEach((x, i) => { const y = 44 + i * 176; text(x.l, W / 2, y, 36, "600", "#fff", { align: "center" }); text(x.v, W / 2, y + 104, 112, "700", "#fff", { align: "center", round: true, max: W - 60 }); });
    brand(W / 2 - brandW(32) / 2, h - 32, 32);
  } else if (look === "route") {
    start(860); shade();
    const k = Math.cos(d.route[0].lat * Math.PI / 180), xs = d.route.map((p) => p.lon * k), ys = d.route.map((p) => p.lat);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = Math.min((W - 100) / Math.max(x1 - x0, 1e-4), 540 / Math.max(y1 - y0, 1e-4));
    ctx.beginPath(); d.route.forEach((p, i) => { const x = W / 2 + (xs[i] - (x0 + x1) / 2) * s, y = 306 - (ys[i] - (y0 + y1) / 2) * s; if (p.brk) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.lineJoin = ctx.lineCap = "round"; ctx.lineWidth = 24; ctx.strokeStyle = "#fff"; ctx.stroke();
    flat(() => { ctx.lineWidth = 13; ctx.strokeStyle = A.main; ctx.stroke(); });
    const list = d.stats.slice(0, 3), w = (W - 40) / list.length;
    list.forEach((x, i) => { const cx = 20 + w * (i + 0.5); text(x.v, cx, 706, 82, "700", "#fff", { align: "center", round: true, max: w - 24 }); text(x.l, cx, 752, 32, "600", "#fff", { align: "center" }); });
    brand(W / 2 - brandW(30) / 2, 828, 30);
  } else if (look === "record") {
    panel(560); head(["#ffdf7e", "#f5b81f"]);
    text("New Record", P, 238, 34, "700", GOLD); text(d.record.v, P, 356, 124, "700", "#fff", { round: true, max: W - P * 2 });
    text(d.record.l, P, 416, 40, "600", SOFT, { max: W - P * 2 }); rule(456); foot(516);
  } else if (look === "full") {
    const rows = d.lines.slice(0, 5), n = d.note ? 46 : 0, h = 500 + n + rows.length * 66; panel(h); head(); note();
    row(d.stats.slice(0, 3), 262 + n, d.stats.length > 2 ? 72 : 88);
    rows.forEach((r, i) => { const y = 402 + n + i * 66; rule(y - 46); text(r.l, P, y, 34, "600", INK, { max: 520 }); text(r.r, W - P, y, 34, "700", A.text, { align: "right", round: true, max: 210 }); });
    rule(h - 110); foot(h - 48);
  } else {
    const n = d.note ? 46 : 0, h = (more.length ? 624 : 476) + n; panel(h); head(); note();
    hero(first, P - 6, 340 + n, 190, W - P * 2 + 6);
    if (more.length) row(more, 440 + n, 64);
    rule(h - 104); foot(h - 44);
  }
  return { canvas: c, w: W, h: c.height / density, open: ["bold", "stack", "route"].includes(look) };
}

/** The picture behind the stats when there's no photo: near black, lit in the accent color. */
export function drawBackdrop(ctx, w, h, d) {
  const A = accentOf(d);
  ctx.fillStyle = "#0b101c"; ctx.fillRect(0, 0, w, h);
  for (const [x, y, r, color, a] of [[0.95, 0.02, 0.95, A.main, "b8"], [0, 0.98, 0.8, A.deep, "80"]]) {
    const g = ctx.createRadialGradient(w * x, h * y, 0, w * x, h * y, h * r * 0.62);
    g.addColorStop(0, color + a); g.addColorStop(1, color + "00"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
}
