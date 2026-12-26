// Put the stats of a workout or run on a photo, then share it. Nothing here leaves the phone until
// they tap Share. Closing it hands the photo back, so it can go on their post too.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { drawBackdrop, drawWidget, firstLook, looksFor } from "../lib/shareWidget";
import { shareImage } from "../services/shareImage";
import { canCopy, copySticker, keepSticker, openInstagramCamera, sendPicture, sendStory, socialTargets } from "../services/social";
import { useNoZoom } from "../ui/confirm";

const W = 1080;
const SHAPES = { story: { label: "Story", h: 1920 }, post: { label: "Post", h: 1350 } };
const LOOK_KEY = "ff-share-look";
const HOW_KEY = "ff-story-how"; // how many times the Instagram steps have been shown
const glass = { background: "rgba(12,18,32,.55)", WebkitBackdropFilter: "blur(18px)", backdropFilter: "blur(18px)", color: "#fff", border: "1px solid rgba(255,255,255,.2)" };
const INSTA = "linear-gradient(90deg,#f58529,#dd2a7b 50%,#8134af)";

const DRAW = {
  camera: <><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></>,
  library: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></>,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17 7h.01" /></>,
  messages: <path d="M21 11.5a8.4 8.4 0 0 1-9 8.3 9.5 9.5 0 0 1-3.6-.7L3 21l1.9-4.6A8 8 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3.2a8.5 8.5 0 0 1 9 8.3z" />,
  facebook: <path d="M17 3h-3a4.5 4.5 0 0 0-4.5 4.5V10H7v4h2.5v7h4v-7h3l.7-4h-3.7V7.800c0-.6.4-1 1-1H17z" />,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2.5" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></>,
  more: <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 7l-4-4-4 4M12 3v12" />,
};
const Icon = ({ n, z = 22 }) => <svg width={z} height={z} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>{DRAW[n]}</svg>;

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
function drawPhoto(ctx, w, h, photo, pan) {
  const s = Math.max(w / photo.width, h / photo.height);
  ctx.drawImage(photo, (w - photo.width * s) * pan.x, (h - photo.height * s) * pan.y, photo.width * s, photo.height * s);
}

/** The photo for a post: 4:5, small enough to load quickly. */
export async function postPhoto(photo, pan) {
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350;
  drawPhoto(c.getContext("2d"), 1080, 1350, photo, pan || { x: 0.5, y: 0.5 });
  for (const q of [0.82, 0.65, 0.45]) { const b = await toBlob(c, "image/jpeg", q); if (b.size < 1400000) return b; }
  return toBlob(c, "image/jpeg", 0.3);
}

export default function ShareStudio(props) {
  const { data, name, text, flash } = props;
  const looks = useMemo(() => looksFor(data), [data]);
  const [saved] = useState(() => { try { return JSON.parse(localStorage.getItem(LOOK_KEY)) || {}; } catch (e) { return {}; } });
  const kind = data.kind; // a favorite for runs and one for lifting
  const [look, setLook] = useState(() => (looks.some((l) => l.id === saved[kind]) ? saved[kind] : firstLook(data)));
  const [shape, setShape] = useState(SHAPES[saved.shape] ? saved.shape : "story");
  const [photo, setPhoto] = useState(props.photo ? props.photo.image : null);
  const [logo, setLogo] = useState(null);
  const [busy, setBusy] = useState(null); // which button is working
  const [apps, setApps] = useState(null); // what this phone can open, null while asking
  const [how, setHow] = useState(null); // the Instagram steps, { saved }
  const kept = useRef(null); // the stats already saved to Photos, so trying twice doesn't save two
  const canvas = useRef(null), camera = useRef(null), library = useRef(null);
  const pan = useRef(props.photo ? props.photo.pan : { x: 0.5, y: 0.5 });
  const spot = useRef({ x: 0.5, y: 0.72, s: 1 }); // the stats: middle point as a share of the picture, and size
  const fingers = useRef(new Map());
  const H = SHAPES[shape].h;
  useNoZoom();

  useEffect(() => { loadImage(import.meta.env.BASE_URL + "icons/icon-192.png").then(setLogo, () => {}); }, []);
  useEffect(() => { let on = true; socialTargets().then((t) => { if (on) setApps(t); }); return () => { on = false; }; }, []);
  const widget = useMemo(() => drawWidget(look, data, logo), [look, data, logo]);
  // Small pictures of the real thing, to pick from.
  const previews = useMemo(() => looks.map((l) => Object.assign({ src: drawWidget(l.id, data, logo, 0.4).canvas.toDataURL() }, l)), [looks, data, logo]);
  useEffect(() => { try { localStorage.setItem(LOOK_KEY, JSON.stringify(Object.assign({}, saved, { [kind]: look, shape }))); } catch (e) { /* storage blocked */ } }, [look, shape]);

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
    if (photo) drawPhoto(ctx, W, H, photo, pan.current); else drawBackdrop(ctx, W, H, data);
    if (photo && widget.open) { // darken the photo softly behind white text, so it reads on a bright one
      ctx.save(); ctx.translate(p.x * W, p.y * H); ctx.scale(widget.w * p.s * 0.78, widget.h * p.s * 0.95);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, "rgba(5,10,22,.42)"); g.addColorStop(0.55, "rgba(5,10,22,.27)"); g.addColorStop(1, "rgba(5,10,22,0)");
      ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
    }
    ctx.drawImage(widget.canvas, p.x * W - (widget.w * p.s) / 2, p.y * H - (widget.h * p.s) / 2, widget.w * p.s, widget.h * p.s);
  }
  const strip = useRef(null);
  useEffect(() => { // keep the picked style in view
    const el = strip.current, on = el && el.querySelector("[aria-pressed=true]");
    if (on) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2, behavior: "smooth" });
  }, [look, logo]);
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
  const sticker = () => toBlob(widget.canvas, "image/png");
  const picture = () => { paint(); return toBlob(canvas.current, "image/jpeg", 0.93); };
  // Runs one button's job, and says so when it fails.
  async function run(id, job) {
    if (busy) return;
    setBusy(id);
    try { await job(); }
    catch (e) { console.warn("share", id, e); flash(e && e.code === "denied" ? "Turn on Photos in iPhone Settings" : "That didn't work. Try More instead.", "err"); }
    setBusy(null);
  }
  /** The photo and the stats apart, so the stats can still be moved in the story. */
  async function storyWith(app) {
    const c = document.createElement("canvas"); c.width = W; c.height = SHAPES.story.h;
    if (photo) drawPhoto(c.getContext("2d"), W, c.height, photo, pan.current); else drawBackdrop(c.getContext("2d"), W, c.height, data);
    await sendStory(app, await toBlob(c, "image/jpeg", 0.9), await sticker());
  }
  const toStory = () => run("story", async () => {
    if (photo) return storyWith("instagram");
    if (!kept.current || kept.current.of !== widget) kept.current = { of: widget, saved: await keepSticker(await sticker()) };
    let seen = 0; try { seen = Number(localStorage.getItem(HOW_KEY)) || 0; } catch (e) { /* storage blocked */ }
    if (seen < 2 || !kept.current.saved) { setHow({ saved: kept.current.saved }); try { localStorage.setItem(HOW_KEY, seen + 1); } catch (e) { /* storage blocked */ } }
    else await openInstagramCamera();
  });
  const share = () => run("more", async () => { if (await shareImage(await picture(), name + ".jpg", text) === "downloaded") flash("Picture downloaded"); });
  const copy = () => run("copy", async () => { await copySticker(sticker); flash("Stats copied"); });
  const close = () => props.onClose(photo ? { image: photo, pan: Object.assign({}, pan.current) } : null);

  const insta = !!(apps && apps.story);
  const more = apps ? [
    apps.instagram && ["instagram", "Post", () => run("instagram", async () => sendPicture("instagram", await picture()))],
    apps.messages && ["messages", "Messages", () => run("messages", async () => sendPicture("messages", await picture()))],
    apps.facebook && ["facebook", "Facebook", () => run("facebook", () => storyWith("facebook"))],
    canCopy() && ["copy", "Copy", copy],
    insta && ["more", "More", share],
  ].filter(Boolean) : [];
  const pill = Object.assign({}, glass, { borderRadius: 999, minHeight: 42, padding: "0 15px", fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 7 });
  const steps = how && ["Take your photo in Instagram", how.saved ? "Tap the sticker button, then Photo" : "Tap and hold, then tap Paste", how.saved ? "Pick your stats, the newest picture" : "Move your stats where you like"];

  // On the page itself, not inside the sheet that opened it, or the sheet's blur traps it.
  return createPortal(
    <div role="dialog" aria-label="Share Photo" style={{ position: "fixed", inset: 0, zIndex: 400, background: "#080c15", color: "#fff", display: "flex", flexDirection: "column", padding: "calc(8px + env(safe-area-inset-top)) 16px calc(10px + env(safe-area-inset-bottom))", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" }}>
      <input ref={camera} data-testid="share-camera" type="file" accept="image/*" capture="environment" onChange={onFile} style={{ display: "none" }} />
      <input ref={library} data-testid="share-library" type="file" accept="image/*" onChange={onFile} style={{ display: "none" }} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", flexShrink: 0 }}>
        <span />
        <div style={{ display: "flex", background: "rgba(255,255,255,.1)", borderRadius: 999, padding: 3 }}>
          {Object.keys(SHAPES).map((k) => <button key={k} aria-pressed={shape === k} onClick={() => setShape(k)} style={{ border: "none", borderRadius: 999, minHeight: 38, minWidth: 76, fontSize: 14, fontWeight: 700, background: shape === k ? "#fff" : "none", color: shape === k ? "#0b1220" : "rgba(255,255,255,.8)" }}>{SHAPES[k].label}</button>)}
        </div>
        <button onClick={close} style={{ justifySelf: "end", background: "none", border: "none", color: "#fff", fontSize: 16, fontWeight: 700, minHeight: 44, padding: "0 4px 0 14px" }}>Done</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", margin: "10px 0", containerType: "size" }}>
        <div style={{ position: "relative", aspectRatio: W + " / " + H, width: "min(100cqw, " + (100 * W / H).toFixed(3) + "cqh)" }}>
          <canvas ref={canvas} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Your picture. Drag the stats to move them."
            style={{ width: "100%", height: "100%", borderRadius: 22, touchAction: "none", display: "block" }} />
          <div style={{ position: "absolute", top: 12, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 8, pointerEvents: "none" }}>
            <button onClick={() => camera.current.click()} aria-label="Take Photo" style={Object.assign({}, pill, { pointerEvents: "auto" }, photo && { padding: 0, width: 42, justifyContent: "center" })}><Icon n="camera" z={18} />{!photo && "Camera"}</button>
            <button onClick={() => library.current.click()} aria-label="Choose Photo" style={Object.assign({}, pill, { pointerEvents: "auto" }, photo && { padding: 0, width: 42, justifyContent: "center" })}><Icon n="library" z={18} />{!photo && "Photos"}</button>
          </div>
        </div>
      </div>

      <div ref={strip} role="group" aria-label="Style" style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -16px", padding: "2px 16px", flexShrink: 0, position: "relative" }}>
        {previews.map((l) => (
          <button key={l.id} aria-label={l.label} aria-pressed={look === l.id} onClick={() => setLook(l.id)} style={{ flexShrink: 0, width: 96, height: 72, borderRadius: 16, padding: 7, border: "2px solid " + (look === l.id ? "#fff" : "transparent"), background: l.id === "light" ? "#39445c" : "#26314a", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <img src={l.src} alt="" draggable={false} style={{ maxWidth: "100%", maxHeight: "100%", display: "block" }} />
          </button>
        ))}
      </div>

      <button onClick={insta ? toStory : share} disabled={!!busy || !apps} style={{ marginTop: 12, flexShrink: 0, border: "none", borderRadius: 16, minHeight: 54, fontSize: 16.5, fontWeight: 700, color: "#fff", background: insta ? INSTA : "linear-gradient(180deg,#2b7cf0,#1a73e8)", display: "flex", alignItems: "center", justifyContent: "center", gap: 9, whiteSpace: "nowrap" }}>
        <Icon n={insta ? "instagram" : "more"} />{busy === "story" || (!insta && busy === "more") ? "One Moment..." : insta ? "Add to Instagram Story" : "Share or Save"}
      </button>
      {more.length > 0 && (
        <div style={{ display: "flex", justifyContent: "space-evenly", marginTop: 10, flexShrink: 0 }}>
          {more.map(([id, label, go]) => (
            <button key={id} onClick={go} disabled={!!busy} style={{ background: "none", border: "none", padding: 0, color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 600, whiteSpace: "nowrap", minWidth: 54, opacity: busy && busy !== id ? 0.5 : 1 }}>
              <span style={{ width: 46, height: 46, borderRadius: "50%", background: busy === id ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.12)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon n={id} z={21} /></span>{label}
            </button>
          ))}
        </div>
      )}

      {how && (
        <div onClick={() => setHow(null)} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "flex-end" }}>
          <div role="dialog" aria-label="Add It in Instagram" onClick={(e) => e.stopPropagation()} style={{ width: "100%", background: "#fff", color: "#1a2332", borderRadius: "28px 28px 0 0", padding: "24px 20px calc(16px + env(safe-area-inset-bottom))" }}>
            <div style={{ fontSize: 22, fontWeight: 800, textAlign: "center" }}>{how.saved ? "Your Stats Are in Photos" : "Your Stats Are Copied"}</div>
            <div style={{ display: "grid", gap: 14, margin: "20px 0 22px" }}>
              {steps.map((t, i) => (
                <div key={t} style={{ display: "flex", alignItems: "center", gap: 13, fontSize: 16, fontWeight: 600 }}>
                  <span style={{ width: 32, height: 32, borderRadius: "50%", background: "#f0f5ff", color: "#1a73e8", fontWeight: 800, fontSize: 15, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>{t}
                </div>
              ))}
            </div>
            <button onClick={() => { setHow(null); run("story", openInstagramCamera); }} style={{ width: "100%", border: "none", borderRadius: 16, minHeight: 54, fontSize: 16.5, fontWeight: 700, color: "#fff", background: INSTA }}>Open Instagram</button>
          </div>
        </div>
      )}
    </div>, document.body);
}
