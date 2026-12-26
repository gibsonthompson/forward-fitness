// Put the stats of a workout or run on a photo, then share it. Nothing here leaves the phone until
// they tap Share. Closing it hands the photo back, so it can go on their post too.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { drawWidget, looksFor } from "../lib/shareWidget";
import { shareImage } from "../services/shareImage";
import SocialRow from "../ui/SocialRow";
import { useNoZoom } from "../ui/confirm";
import { Capacitor } from "@capacitor/core";

const W = 1080;
const SHAPES = { story: { label: "Story", h: 1920 }, post: { label: "Post", h: 1350 } };
const LOOK_KEY = "ff-share-look";
const btn = { border: "none", borderRadius: 14, minHeight: 50, fontSize: 15, fontWeight: 700, color: "#fff", background: "rgba(255,255,255,.14)", padding: "0 14px" };

function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image")); i.src = src; });
}
/** Drawing it again drops the location and everything else stored inside the photo. */
async function openPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const s = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("blob"))), type, q));

/** pan: 0 to 1 on each axis, where 0.5 is the middle. */
function drawBackground(ctx, w, h, photo, pan) {
  if (!photo) {
    const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, "#1f7af0"); g.addColorStop(1, "#0a2a78");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); return;
  }
  const s = Math.max(w / photo.width, h / photo.height);
  ctx.drawImage(photo, (w - photo.width * s) * pan.x, (h - photo.height * s) * pan.y, photo.width * s, photo.height * s);
}

/** The photo for a post: 4:5, small enough to load quickly. */
export async function postPhoto(photo, pan) {
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350;
  drawBackground(c.getContext("2d"), 1080, 1350, photo, pan || { x: 0.5, y: 0.5 });
  for (const q of [0.82, 0.65, 0.45]) { const b = await toBlob(c, "image/jpeg", q); if (b.size < 1400000) return b; }
  return toBlob(c, "image/jpeg", 0.3);
}

export default function ShareStudio(props) {
  const { data, name, text, flash } = props;
  const looks = useMemo(() => looksFor(data), [data]);
  const [saved] = useState(() => { try { return JSON.parse(localStorage.getItem(LOOK_KEY)) || {}; } catch (e) { return {}; } });
  const [look, setLook] = useState(() => (looks.some((l) => l.id === saved.look) ? saved.look : data.record ? "record" : "stats"));
  const [shape, setShape] = useState(SHAPES[saved.shape] ? saved.shape : "story");
  const [photo, setPhoto] = useState(props.photo ? props.photo.image : null);
  const [logo, setLogo] = useState(null);
  const [busy, setBusy] = useState(false);
  const canvas = useRef(null), camera = useRef(null), library = useRef(null);
  const pan = useRef(props.photo ? props.photo.pan : { x: 0.5, y: 0.5 });
  const spot = useRef({ x: 0.5, y: 0.76, s: 1 }); // the stats: middle point as a share of the picture, and size
  const fingers = useRef(new Map());
  const H = SHAPES[shape].h;
  useNoZoom();

  useEffect(() => { loadImage(import.meta.env.BASE_URL + "icons/icon-192.png").then(setLogo, () => {}); }, []);
  const widget = useMemo(() => drawWidget(look, data, logo), [look, data, logo]);
  useEffect(() => { try { localStorage.setItem(LOOK_KEY, JSON.stringify({ look, shape })); } catch (e) { /* storage blocked */ } }, [look, shape]);

  // Keep it inside the picture whatever its size.
  function settle() {
    const p = spot.current; p.s = clamp(p.s, 0.45, 1.2);
    const hw = (widget.w * p.s) / 2 / W, hh = (widget.h * p.s) / 2 / H;
    p.x = clamp(p.x, Math.min(hw, 0.5), Math.max(1 - hw, 0.5)); p.y = clamp(p.y, Math.min(hh, 0.5), Math.max(1 - hh, 0.5));
  }
  function paint() {
    const c = canvas.current; if (!c) return;
    settle();
    const ctx = c.getContext("2d"), p = spot.current;
    ctx.clearRect(0, 0, W, H);
    drawBackground(ctx, W, H, photo, pan.current);
    if (photo && widget.open) { // darken the photo softly behind white text, so it reads on a bright one
      ctx.save(); ctx.translate(p.x * W, p.y * H); ctx.scale(widget.w * p.s * 0.78, widget.h * p.s * 0.95);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, "rgba(5,10,22,.72)"); g.addColorStop(0.55, "rgba(5,10,22,.5)"); g.addColorStop(1, "rgba(5,10,22,0)");
      ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
    }
    ctx.drawImage(widget.canvas, p.x * W - (widget.w * p.s) / 2, p.y * H - (widget.h * p.s) / 2, widget.w * p.s, widget.h * p.s);
  }
  const frame = useRef(0);
  function repaint() { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(paint); }
  useEffect(() => { paint(); }, [widget, photo, shape]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // One finger on the stats moves them, anywhere else moves the photo. Two fingers resize the stats.
  const at = (e) => { const r = canvas.current.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  function down(e) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const q = at(e), p = spot.current;
    q.onStats = Math.abs(q.x - p.x) * W < (widget.w * p.s) / 2 + 30 && Math.abs(q.y - p.y) * H < (widget.h * p.s) / 2 + 30;
    fingers.current.set(e.pointerId, q);
  }
  const spread = () => { const [a, b] = [...fingers.current.values()]; return Math.hypot((a.x - b.x) * W, (a.y - b.y) * H); };
  function move(e) {
    const was = fingers.current.get(e.pointerId); if (!was) return;
    const before = fingers.current.size === 2 ? spread() : 0;
    const now = Object.assign(at(e), { onStats: was.onStats });
    fingers.current.set(e.pointerId, now);
    const dx = now.x - was.x, dy = now.y - was.y;
    if (before) { if (before > 20) spot.current.s *= spread() / before; }
    else if (was.onStats || !photo) { if (was.onStats) { spot.current.x += dx; spot.current.y += dy; } }
    else {
      const s = Math.max(W / photo.width, H / photo.height), ox = photo.width * s - W, oy = photo.height * s - H;
      if (ox > 1) pan.current.x = clamp(pan.current.x - (dx * W) / ox, 0, 1);
      if (oy > 1) pan.current.y = clamp(pan.current.y - (dy * H) / oy, 0, 1);
    }
    repaint();
  }
  const up = (e) => fingers.current.delete(e.pointerId);

  async function onFile(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = "";
    if (!f) return;
    try { pan.current = { x: 0.5, y: 0.5 }; setPhoto(await openPhoto(f)); }
    catch (err) { flash("That photo couldn't be opened. Try another one.", "err"); }
  }
  async function socialParts() {
    paint();
    const parts = { image: await toBlob(canvas.current, "image/jpeg", 0.93), sticker: await toBlob(widget.canvas, "image/png") };
    if (photo) {
      const c = document.createElement("canvas"); c.width = W; c.height = SHAPES.story.h;
      drawBackground(c.getContext("2d"), W, SHAPES.story.h, photo, pan.current);
      parts.background = await toBlob(c, "image/jpeg", 0.9);
    }
    return parts;
  }
  async function send(statsOnly) {
    if (busy) return; setBusy(true);
    try {
      paint();
      const blob = statsOnly ? await toBlob(widget.canvas, "image/png") : await toBlob(canvas.current, "image/jpeg", 0.93);
      const out = await shareImage(blob, name + (statsOnly ? "-stats.png" : ".jpg"), statsOnly ? undefined : text);
      if (out === "downloaded") flash("Picture downloaded");
    } catch (err) { flash("Couldn't make the picture. Try again.", "err"); }
    setBusy(false);
  }
  const close = () => props.onClose(photo ? { image: photo, pan: Object.assign({}, pan.current) } : null);
  const chip = (on) => ({ flexShrink: 0, border: "none", borderRadius: 12, minHeight: 42, padding: "0 15px", fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", background: on ? "#fff" : "rgba(255,255,255,.12)", color: on ? "#0b1220" : "#fff" });

  // On the page itself, not inside the sheet that opened it, or the sheet's blur traps it.
  return createPortal(
    <div role="dialog" aria-label="Share Photo" style={{ position: "fixed", inset: 0, zIndex: 400, background: "#0b1220", color: "#fff", display: "flex", flexDirection: "column", padding: "calc(10px + env(safe-area-inset-top)) 16px calc(12px + env(safe-area-inset-bottom))", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" }}>
      <input ref={camera} data-testid="share-camera" type="file" accept="image/*" capture="environment" onChange={onFile} style={{ display: "none" }} />
      <input ref={library} data-testid="share-library" type="file" accept="image/*" onChange={onFile} style={{ display: "none" }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", background: "rgba(255,255,255,.1)", borderRadius: 13, padding: 3 }}>
          {Object.keys(SHAPES).map((k) => <button key={k} aria-pressed={shape === k} onClick={() => setShape(k)} style={{ border: "none", borderRadius: 10, minHeight: 38, padding: "0 18px", fontSize: 14, fontWeight: 700, background: shape === k ? "#fff" : "none", color: shape === k ? "#0b1220" : "#fff" }}>{SHAPES[k].label}</button>)}
        </div>
        <button onClick={close} style={Object.assign({}, btn, { minHeight: 44, padding: "0 18px" })}>Done</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "12px 0", containerType: "size" }}>
        <canvas ref={canvas} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Your picture. Drag the stats to move them."
          style={{ aspectRatio: W + " / " + H, width: "min(100cqw, " + (100 * W / H).toFixed(3) + "cqh)", borderRadius: 18, touchAction: "none", display: "block" }} />
      </div>
      <div style={{ textAlign: "center", fontSize: 13, color: "rgba(255,255,255,.6)", marginBottom: 10 }}>Drag to move. Pinch to resize.</div>

      <div style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -16px 10px", padding: "0 16px" }}>
        {looks.map((l) => <button key={l.id} aria-pressed={look === l.id} onClick={() => setLook(l.id)} style={chip(look === l.id)}>{l.label}</button>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button onClick={() => camera.current.click()} style={btn}>Take Photo</button>
        <button onClick={() => library.current.click()} style={btn}>{photo ? "Change Photo" : "Choose Photo"}</button>
        <button onClick={() => send(true)} disabled={busy} style={btn}>Stats Only</button>
        <button onClick={() => send(false)} disabled={busy} style={Object.assign({}, btn, { background: "linear-gradient(180deg,#2b7cf0,#1a73e8)" })}>{busy ? "One Moment..." : Capacitor.isNativePlatform() ? "Share or Save" : "Share"}</button>
      </div>
      <SocialRow dark getParts={socialParts} flash={flash} style={{ marginTop: 8 }} />
      {look === "route" && <div style={{ textAlign: "center", fontSize: 12.5, color: "rgba(255,255,255,.6)", marginTop: 10 }}>Your start and finish are left off the route.</div>}
    </div>, document.body);
}
