// Food: today's totals, the meal list, and logging by photo, description or hand.
// Photos stay in memory only while they're being estimated. They are never saved anywhere.
import { useState, useEffect, useRef, useImperativeHandle, forwardRef } from "react";
import { cardStyle, fieldStyle, labelStyle, primaryBtn, navBtnStyle, BORDER } from "../ui/theme";
import { appConfirm } from "../ui/confirm";
import { Segmented, BarChart } from "../ui/components";
import { ACCENT, INK, MUTED, FAINT, body, ghostBtn, Grid, NumField, Sheet, Spinner } from "../ui/form";
import { totals, scaleItem, mealForHour, dailyTotals, MEALS } from "../lib/nutrition";
import { dayStr, shiftDate } from "../lib/dates";
import { prettyShort } from "../lib/format";
import { loadFood, addFood, updateFood, deleteFood, photoToJpeg, estimateMeal } from "../services/food";

const GREEN = "#16a34a";
const MACROS = [["protein", "Protein", "#1a73e8", "proteinTarget"], ["carbs", "Carbs", "#f59e0b", "carbTarget"], ["fat", "Fat", "#a855f7", "fatTarget"]];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const BLANK = { name: "", portion: "", calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

export function CameraIcon(props) {
  return <svg width={props.size || 20} height={props.size || 20} viewBox="0 0 24 24" fill="none" stroke={props.color || "currentColor"} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>;
}

export function CalorieRing(props) {
  const { eaten, target, size = 132 } = props;
  const R = 52, C = 2 * Math.PI * R;
  const f = target ? Math.min(1, eaten / target) : 0;
  const left = target ? target - eaten : 0;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox="0 0 120 120" style={{ transform: "rotate(-90deg)" }}>
        <circle cx="60" cy="60" r={R} fill="none" stroke={props.track || "#eef1f5"} strokeWidth="11" />
        {f > 0 && <circle cx="60" cy="60" r={R} fill="none" stroke={props.color || GREEN} strokeWidth="11" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - f)} style={{ transition: "stroke-dashoffset .6s cubic-bezier(.22,1,.36,1)" }} />}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: size * 0.21, fontWeight: 800, letterSpacing: "-.03em", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{(target ? Math.abs(left) : eaten).toLocaleString()}</span>
        <span style={{ fontSize: Math.max(10.5, size * 0.092), color: props.light ? "rgba(255,255,255,.85)" : MUTED, marginTop: 4, fontWeight: 600 }}>{!target ? "calories" : left >= 0 ? "left" : "over"}</span>
      </div>
    </div>
  );
}

export default function FoodTab(props) {
  const { profile, capture, version, flash } = props;
  const today = dayStr();
  const [date, setDate] = useState(today);
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState(false);
  const [editTargets, setEditTargets] = useState(false);
  const from = shiftDate(date < shiftDate(today, -6) ? date : today, -6);

  useEffect(() => {
    let live = true;
    setError(false);
    loadFood(from).then((r) => { if (live) setEntries(r); }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [from, version]);
  const reload = () => { setError(false); loadFood(from).then(setEntries).catch(() => setError(true)); };

  const day = (entries || []).filter((e) => e.date === date);
  const t = totals(day);
  const byDay = {};
  dailyTotals(entries).forEach((d) => { byDay[d.date] = d; });
  const week = Array.from({ length: 7 }, (_, i) => shiftDate(date, i - 6));
  const logged = week.filter((d) => byDay[d]);
  const avg = (k) => (logged.length ? Math.round(logged.reduce((s, d) => s + byDay[d][k], 0) / logged.length) : 0);
  // Meals eaten before, to log again in one tap.
  const again = [];
  (entries || []).forEach((e) => { if (again.length < 4 && e.date !== date && !again.some((x) => x.name === e.name) && !day.some((x) => x.name === e.name)) again.push(e); });
  if (again.length % 2) again.pop();

  async function repeat(e) {
    try {
      await addFood({ date, meal: mealForHour(new Date().getHours()), name: e.name, items: e.items, calories: e.calories, protein_g: e.protein_g, carbs_g: e.carbs_g, fat_g: e.fat_g, source: "manual" });
      flash(e.name + " logged"); reload();
    } catch (x) { flash("Could not log that. Try again.", "err"); }
  }

  const hasTargets = profile.calorieTarget || profile.proteinTarget;
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <button onClick={() => setDate(shiftDate(date, -1))} aria-label="Day before" style={navBtnStyle}>‹</button>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{date === today ? "Today" : date === shiftDate(today, -1) ? "Yesterday" : prettyShort(date)}</div>
          {date !== today && <button onClick={() => setDate(today)} style={{ background: "none", border: "none", color: ACCENT, fontSize: 13, fontWeight: 700, padding: "2px 8px" }}>Go to Today</button>}
        </div>
        <button onClick={() => setDate(shiftDate(date, 1))} disabled={date >= today} aria-label="Day after" style={Object.assign({}, navBtnStyle, { opacity: date >= today ? 0.35 : 1 })}>›</button>
      </div>

      {error && <div style={Object.assign({}, cardStyle, { textAlign: "center", padding: 24 })}><div style={{ fontSize: 16, fontWeight: 800 }}>Your Food Log Didn't Load</div><p style={Object.assign({}, body, { margin: "6px 0 14px" })}>Check your connection and try again.</p><button onClick={reload} style={ghostBtn}>Try Again</button></div>}
      {!entries && !error && <div style={Object.assign({}, cardStyle, { padding: 60 })}><Spinner /></div>}

      {entries && (
        <div style={Object.assign({}, cardStyle, { padding: 18 })}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <CalorieRing eaten={t.calories} target={profile.calorieTarget} />
            <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 12 }}>
              {MACROS.map(([k, label, color, tk]) => (
                <div key={k}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, marginBottom: 5 }}><span style={{ fontWeight: 700 }}>{label}</span><span style={{ color: MUTED, fontVariantNumeric: "tabular-nums" }}><strong style={{ color: INK }}>{t[k]}</strong>{profile[tk] ? " / " + profile[tk] : ""} g</span></div>
                  <div style={{ height: 7, borderRadius: 7, background: "#eef1f5", overflow: "hidden" }}><div style={{ height: "100%", width: (profile[tk] ? Math.min(100, (t[k] / profile[tk]) * 100) : 0) + "%", background: color, borderRadius: 7, transition: "width .5s cubic-bezier(.22,1,.36,1)" }} /></div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f3f4f6", marginTop: 16, paddingTop: 8 }}>
            <span style={{ fontSize: 13.5, color: MUTED }}>{t.calories.toLocaleString()} eaten{profile.calorieTarget ? " of " + profile.calorieTarget.toLocaleString() : ""}</span>
            <button onClick={() => setEditTargets(true)} style={{ background: "none", border: "none", color: ACCENT, fontSize: 14, fontWeight: 700, minHeight: 40, padding: "0 2px" }}>{hasTargets ? "Edit Targets" : "Set Targets"}</button>
          </div>
        </div>
      )}

      <button onClick={() => capture.current.snap(date)} style={Object.assign({}, primaryBtn, { display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 8, background: "linear-gradient(180deg,#22b45a,#16a34a)", boxShadow: "0 2px 6px rgba(22,163,74,.28), 0 8px 20px rgba(22,163,74,.2)" })}><CameraIcon color="#fff" /> Snap a Meal</button>
      <div style={{ marginBottom: 20 }}>
        <Grid cols={3} gap={8}>
          {[["Choose Photo", "choose"], ["Describe It", "describe"], ["Type It In", "manual"]].map(([l, fn]) => <button key={fn} onClick={() => capture.current[fn](date)} style={Object.assign({}, ghostBtn, { padding: "12px 4px", fontSize: 14, minHeight: 48 })}>{l}</button>)}
        </Grid>
      </div>

      {entries && day.length === 0 && <div style={Object.assign({}, cardStyle, { textAlign: "center", padding: 24 })}><div style={{ fontSize: 16, fontWeight: 800 }}>Nothing Logged {date === today ? "Yet" : "This Day"}</div><p style={Object.assign({}, body, { marginTop: 6, textWrap: "balance" })}>Take a photo of your plate and get an estimate of the calories and protein in seconds.</p></div>}
      {MEALS.filter((m) => day.some((e) => e.meal === m)).map((m) => {
        const inMeal = day.filter((e) => e.meal === m).slice().reverse();
        return (
          <div key={m} style={{ marginBottom: 16 }}>
            <div style={Object.assign({}, labelStyle, { marginBottom: 8, display: "flex", justifyContent: "space-between" })}><span>{m === "snack" ? "Snacks" : cap(m)}</span><span>{totals(inMeal).calories.toLocaleString()} cal</span></div>
            <div style={Object.assign({}, cardStyle, { padding: "2px 16px", marginBottom: 0 })}>
              {inMeal.map((e, i) => (
                <button key={e.id} onClick={() => capture.current.edit(e)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", background: "none", border: "none", borderTop: i ? "1px solid #f3f4f6" : "none", padding: "13px 0", minHeight: 58, color: INK }}>
                  <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15, fontWeight: 700, overflowWrap: "anywhere" }}>{e.name}</span><span style={{ display: "block", fontSize: 13, color: MUTED, marginTop: 2 }}>{Math.round(e.protein_g)} g protein  ·  {Math.round(e.carbs_g)} g carbs  ·  {Math.round(e.fat_g)} g fat</span></span>
                  <span style={{ fontSize: 17, fontWeight: 800, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{e.calories.toLocaleString()}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {again.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={Object.assign({}, labelStyle, { marginBottom: 8 })}>Log Again</div>
          <Grid gap={8}>{again.map((e) => <button key={e.id} onClick={() => repeat(e)} style={Object.assign({}, ghostBtn, { textAlign: "left", padding: "12px 14px", fontWeight: 600, fontSize: 14, lineHeight: 1.3 })}><span style={{ display: "block", fontWeight: 700, color: INK }}>{e.name}</span><span style={{ fontSize: 12.5, color: MUTED }}>{e.calories} cal, {Math.round(e.protein_g)} g protein</span></button>)}</Grid>
        </div>
      )}

      {entries && logged.length > 1 && (
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}><span style={{ fontSize: 16, fontWeight: 800 }}>Last 7 Days</span><span style={{ fontSize: 13, color: MUTED }}>Avg {avg("calories").toLocaleString()} cal, {avg("protein")} g protein</span></div>
          <BarChart bars={week.map((d) => { const p = d.split("-").map(Number); return { value: byDay[d] ? byDay[d].calories : 0, label: ["S", "M", "T", "W", "T", "F", "S"][new Date(p[0], p[1] - 1, p[2]).getDay()] }; })} format={(v) => v.toLocaleString()} />
          <p style={{ fontSize: 12.5, color: FAINT, margin: "10px 0 0" }}>Averages use only the days you logged.</p>
        </div>
      )}
      <p style={{ fontSize: 12.5, color: FAINT, textAlign: "center", lineHeight: 1.5, margin: "8px 12px 0", textWrap: "balance" }}>Photo estimates can be well off, mostly on portions and hidden oil. Fix anything that looks wrong.</p>
      {editTargets && <TargetsSheet profile={profile} onSave={props.onSaveProfile} onGoals={props.onGoals} onClose={() => setEditTargets(false)} />}
    </div>
  );
}

function TargetsSheet(props) {
  const p = props.profile;
  const str = (v) => (v ? String(v) : "");
  const [v, setV] = useState({ calorieTarget: str(p.calorieTarget), proteinTarget: str(p.proteinTarget), carbTarget: str(p.carbTarget), fatTarget: str(p.fatTarget) });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (x) => setV((o) => Object.assign({}, o, { [k]: x }));
  async function save() {
    const out = {};
    for (const k in v) out[k] = Number(v[k]) > 0 ? Math.round(Number(v[k])) : null;
    if (out.calorieTarget && (out.calorieTarget < 1200 || out.calorieTarget > 8000)) return setErr("Set calories between 1,200 and 8,000. Going lower needs a doctor or dietitian.");
    if (Math.max(out.proteinTarget, out.carbTarget, out.fatTarget) > 1000) return setErr("Those grams look too high. Check them.");
    setBusy(true);
    if (await props.onSave(out, "Targets saved")) props.onClose(); else setBusy(false);
  }
  return (
    <Sheet title="Daily Targets" onClose={props.onClose} footer={<button onClick={save} disabled={busy} style={primaryBtn}>{busy ? "Saving..." : "Save Targets"}</button>}>
      <Grid>
        <NumField label="Calories" value={v.calorieTarget} onChange={set("calorieTarget")} placeholder="2400" />
        <NumField label="Protein" value={v.proteinTarget} onChange={set("proteinTarget")} placeholder="150" suffix="g" />
        <NumField label="Carbs" value={v.carbTarget} onChange={set("carbTarget")} placeholder="260" suffix="g" />
        <NumField label="Fat" value={v.fatTarget} onChange={set("fatTarget")} placeholder="75" suffix="g" />
      </Grid>
      {err && <div style={{ color: "#dc2626", fontSize: 14, fontWeight: 600, marginTop: 12 }}>{err}</div>}
      <button onClick={() => { props.onClose(); props.onGoals(); }} style={Object.assign({}, ghostBtn, { marginTop: 16, color: ACCENT })}>Work Them Out From My Goals</button>
    </Sheet>
  );
}

// ─── Logging. Lives at the top of the app so Home and Food can both open the camera in one tap. ───
export const MealCapture = forwardRef(function MealCapture(props, ref) {
  const { profile, flash } = props;
  const [view, setView] = useState(null); // consent, describe, working, review, failed
  const [meal, setMeal] = useState(null); // what's being reviewed
  const [photo, setPhoto] = useState(null); // data URL, in memory only
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const camera = useRef(null), library = useRef(null);
  const date = useRef(dayStr());
  const wants = useRef("snap");
  const ctrl = useRef(null);

  // The phone only opens the camera straight from a tap, so nothing may be awaited before click().
  function open(kind) {
    if (kind === "describe") setView("describe");
    else (kind === "snap" ? camera : library).current.click();
  }
  function ask(kind, d) {
    date.current = d || dayStr();
    setText(""); setErr(""); setPhoto(null); setMeal(null);
    wants.current = kind;
    if (profile.aiFoodOk) open(kind); else setView("consent");
  }
  useImperativeHandle(ref, () => ({
    snap: (d) => ask("snap", d), choose: (d) => ask("choose", d), describe: (d) => ask("describe", d),
    manual: (d) => { date.current = d || dayStr(); setPhoto(null); setErr(""); setMeal({ name: "", meal: mealForHour(new Date().getHours()), items: [BLANK], source: "manual" }); setView("review"); },
    edit: (e) => { date.current = e.date; setPhoto(null); setErr(""); setMeal({ id: e.id, name: e.name, meal: e.meal, source: e.source, items: e.items && e.items.length ? e.items : [{ name: e.name, portion: "", calories: e.calories, protein_g: Number(e.protein_g), carbs_g: Number(e.carbs_g), fat_g: Number(e.fat_g) }] }); setView("review"); },
  }));

  function close() {
    if (ctrl.current) ctrl.current.abort();
    ctrl.current = null;
    setView(null); setPhoto(null); setMeal(null); setBusy(false);
  }

  async function estimate(image, words) {
    const c = new AbortController();
    ctrl.current = c;
    setView("working"); setErr("");
    try {
      const est = await estimateMeal({ image, text: words }, c.signal);
      if (ctrl.current !== c) return;
      if (!est) { setErr(image ? "No food found in that photo. Try again closer up, with good light." : "Couldn't tell what that meal was. Add a bit more detail."); setView("failed"); return; }
      setMeal({ name: est.name, meal: mealForHour(new Date().getHours()), items: est.items, source: image ? "photo" : "text", confidence: est.confidence, note: est.note });
      setView("review");
    } catch (e) {
      if (ctrl.current !== c || (e && e.name === "AbortError")) return;
      setErr(e.message); setView("failed");
    }
  }

  async function onFile(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!file) return;
    setView("working");
    let img;
    try { img = await photoToJpeg(file); }
    catch (e) { setErr("That photo couldn't be opened. Try another one."); setView("failed"); return; }
    setPhoto(img);
    estimate(img, "");
  }

  async function save() {
    const items = meal.items.filter((i) => i.name.trim() || i.calories || i.protein_g || i.carbs_g || i.fat_g).map((i) => Object.assign({}, i, { name: i.name.trim() || "Food" }));
    const name = (meal.name.trim() || items.map((i) => i.name).join(", ")).slice(0, 120);
    if (!items.length || name === "Food" && !meal.name.trim()) return setErr("Give it a name and at least a calorie count.");
    const t = totals(items);
    if (!t.calories && !t.protein) return setErr("Add the calories or protein.");
    if (t.calories > 20000 || Math.max(t.protein, t.carbs, t.fat) > 2000) return setErr("Those numbers are too high to be one meal. Check them.");
    const row = { name, meal: meal.meal, items: items.slice(0, 20), calories: t.calories, protein_g: t.protein, carbs_g: t.carbs, fat_g: t.fat };
    setBusy(true); setErr("");
    try {
      if (meal.id) await updateFood(meal.id, row); else await addFood(Object.assign({ date: date.current, source: meal.source }, row));
      flash(meal.id ? "Meal updated" : name + " logged");
      close(); props.onSaved();
    } catch (e) { setBusy(false); setErr("That didn't save. Check your connection and try again."); }
  }
  async function remove() {
    if (!(await appConfirm({ title: "Delete This Meal?", message: "It's removed from your food log.", confirmLabel: "Delete", danger: true }))) return;
    try { await deleteFood(meal.id); flash("Meal deleted"); close(); props.onSaved(); }
    catch (e) { setErr("Could not delete it. Try again."); }
  }

  const inputs = (
    <>
      <input ref={camera} data-testid="camera" type="file" accept="image/*" capture="environment" onChange={onFile} style={{ display: "none" }} />
      <input ref={library} data-testid="library" type="file" accept="image/*" onChange={onFile} style={{ display: "none" }} />
    </>
  );
  // The inputs stay mounted in one place, or the photo is lost when the camera closes.
  return (
    <>
      {inputs}
      {view === "consent" && (
        <Sheet title="Before Your First Estimate" onClose={close} footer={<Grid><button onClick={() => { close(); }} style={ghostBtn}>Not Now</button><button onClick={() => { const k = wants.current; setView(null); open(k); props.onSaveProfile({ aiFoodOk: true }); }} style={Object.assign({}, primaryBtn, { minHeight: 50, padding: 14 })}>Continue</button></Grid>}>
          <div style={{ display: "grid", gap: 16, padding: "4px 0 10px" }}>
            {CONSENT.map(([d, line]) => (
              <div key={line} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 38, height: 38, borderRadius: 12, background: "#f0f5ff", display: "grid", placeItems: "center", flexShrink: 0 }}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke={ACCENT} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg></span>
                <span style={{ fontSize: "min(15px, 3.9vw)", fontWeight: 600, color: INK, whiteSpace: "nowrap" }}>{line}</span>
              </div>
            ))}
          </div>
        </Sheet>
      )}
      {view === "describe" && (
        <Sheet title="Describe Your Meal" onClose={close} footer={<button disabled={text.trim().length < 3} onClick={() => estimate(null, text.trim())} style={Object.assign({}, primaryBtn, { opacity: text.trim().length < 3 ? 0.5 : 1 })}>Estimate It</button>}>
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} rows={4} placeholder="Two eggs, two slices of toast with butter, and a coffee with milk" style={Object.assign({}, fieldStyle, { resize: "none", lineHeight: 1.45 })} />
          <p style={Object.assign({}, body, { fontSize: 13, marginTop: 8 })}>Amounts make it more accurate.</p>
        </Sheet>
      )}
      {view === "working" && (
        <Sheet title="Estimating Your Meal" onClose={close}>
          {photo && <img src={photo} alt="" style={{ width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 16, display: "block" }} />}
          <div style={{ padding: "26px 0 18px", textAlign: "center" }}><Spinner /><p style={Object.assign({}, body, { marginTop: 14 })}>Working out what's on your plate. This takes a few seconds.</p></div>
        </Sheet>
      )}
      {view === "failed" && (
        <Sheet title="No Estimate This Time" onClose={close} footer={<Grid><button onClick={() => { setPhoto(null); setErr(""); setMeal({ name: "", meal: mealForHour(new Date().getHours()), items: [BLANK], source: "manual" }); setView("review"); }} style={ghostBtn}>Type It In</button><button onClick={() => (wants.current === "describe" ? setView("describe") : open(wants.current))} style={Object.assign({}, primaryBtn, { minHeight: 50, padding: 14 })}>Try Again</button></Grid>}>
          <p style={Object.assign({}, body, { fontSize: 15, color: INK, padding: "4px 0 10px" })}>{err}</p>
        </Sheet>
      )}
      {view === "review" && meal && <Review meal={meal} setMeal={setMeal} photo={photo} err={err} busy={busy} onSave={save} onDelete={remove} onClose={close} />}
    </>
  );
});

// One line each, on every iPhone size.
const CONSENT = [
  ["M22 2L11 13M22 2l-7 20-4-9-9-4z", "Meals are sent to Anthropic's AI"],
  ["M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14", "ForwardFit never saves your photo"],
  ["M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM4 3l16 18", "Your name and location stay out"],
  ["M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z", "Or type any meal in by hand"],
];

function Review(props) {
  const { meal, setMeal, photo } = props;
  const [open, setOpen] = useState(meal.items.length === 1 && !meal.items[0].name ? 0 : null);
  const t = totals(meal.items);
  const setItem = (i, patch) => setMeal((m) => Object.assign({}, m, { items: m.items.map((x, j) => (j === i ? Object.assign({}, x, patch) : x)) }));
  const CONF = { high: ["Good Estimate", "#15803d", "#f0fdf4"], medium: ["Fair Estimate", "#b45309", "#fffbeb"], low: ["Rough Guess", "#b45309", "#fffbeb"] };
  const conf = CONF[meal.confidence];
  return (
    <Sheet sticky title={meal.id ? "Edit Meal" : meal.source === "manual" ? "Add a Meal" : "Check Your Meal"} onClose={props.onClose} footer={
      <div>
        {props.err && <div role="alert" style={{ color: "#dc2626", fontSize: 14, fontWeight: 600, marginBottom: 10 }}>{props.err}</div>}
        <div style={{ display: "flex", gap: 8 }}>
          {meal.id && <button onClick={props.onDelete} style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", borderRadius: 14, padding: "0 18px", fontSize: 15, fontWeight: 700 }}>Delete</button>}
          <button onClick={props.onSave} disabled={props.busy} style={Object.assign({}, primaryBtn, { flex: 1, width: "auto", opacity: props.busy ? 0.7 : 1 })}>{props.busy ? "Saving..." : meal.id ? "Save Changes" : "Log This Meal"}</button>
        </div>
      </div>
    }>
      <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 14 }}>
        {photo && <img src={photo} alt="Your meal" style={{ width: 84, height: 84, objectFit: "cover", borderRadius: 16, flexShrink: 0 }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-.03em", lineHeight: 1 }}>{t.calories.toLocaleString()} <span style={{ fontSize: 15, fontWeight: 600, color: MUTED, letterSpacing: 0 }}>cal</span></div>
          <div style={{ fontSize: 13.5, color: MUTED, marginTop: 6 }}><strong style={{ color: INK }}>{t.protein} g</strong> protein  ·  {t.carbs} g carbs  ·  {t.fat} g fat</div>
          {conf && <span style={{ display: "inline-block", marginTop: 8, fontSize: 12, fontWeight: 700, color: conf[1], background: conf[2], borderRadius: 8, padding: "4px 9px" }}>{conf[0]}</span>}
        </div>
      </div>
      {meal.note && <p style={Object.assign({}, body, { fontSize: 13.5, background: "#f7f9fc", borderRadius: 12, padding: "10px 12px", marginBottom: 12 })}>{meal.note}</p>}
      <input value={meal.name} onChange={(e) => setMeal((m) => Object.assign({}, m, { name: e.target.value.slice(0, 120) }))} placeholder="Name this meal" aria-label="Meal name" style={Object.assign({}, fieldStyle, { fontWeight: 700, marginBottom: 10 })} />
      <Segmented value={meal.meal} onChange={(v) => setMeal((m) => Object.assign({}, m, { meal: v }))} options={MEALS.map((m) => ({ id: m, label: cap(m) }))} />
      {meal.items.map((it, i) => (
        <div key={i} style={{ border: "1px solid " + (open === i ? "#cfe0fb" : BORDER), borderRadius: 14, marginBottom: 8, overflow: "hidden" }}>
          <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", background: "none", border: "none", padding: "12px 14px", minHeight: 56, color: INK }}>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15, fontWeight: 700, overflowWrap: "anywhere" }}>{it.name || "New Item"}</span><span style={{ display: "block", fontSize: 13, color: MUTED, marginTop: 1 }}>{[it.portion, Math.round(it.protein_g) + " g protein"].filter(Boolean).join("  ·  ")}</span></span>
            <span style={{ fontSize: 16, fontWeight: 800, flexShrink: 0 }}>{it.calories}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={FAINT} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: open === i ? "rotate(180deg)" : "none", transition: "transform .2s", flexShrink: 0 }}><path d="M6 9l6 6 6-6" /></svg>
          </button>
          {open === i && (
            <div style={{ padding: "2px 14px 14px" }}>
              <input value={it.name} onChange={(e) => setItem(i, { name: e.target.value.slice(0, 60) })} placeholder="What was it?" aria-label="Food name" style={Object.assign({}, fieldStyle, { marginBottom: 10 })} />
              {it.calories > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: FAINT, marginBottom: 6 }}>How Much Did You Have?</div>
                  <Grid cols={4} gap={6}>{[["Half", 0.5], ["A Bit Less", 0.75], ["A Bit More", 1.25], ["Double", 2]].map(([l, f]) => <button key={l} onClick={() => setItem(i, Object.assign(scaleItem(it, f), { portion: "" }))} style={Object.assign({}, ghostBtn, { padding: "8px 2px", fontSize: 13, minHeight: 44, borderRadius: 11 })}>{l}</button>)}</Grid>
                </div>
              )}
              <Grid>{[["calories", "Calories", ""], ["protein_g", "Protein", "g"], ["carbs_g", "Carbs", "g"], ["fat_g", "Fat", "g"]].map(([k, l, u]) => <NumField key={k} label={l} suffix={u} value={it[k] === 0 ? "" : it[k]} placeholder="0" decimal={!!u} onChange={(v) => setItem(i, { [k]: Math.max(0, k === "calories" ? Math.round(Number(v) || 0) : Number(v) || 0) })} />)}</Grid>
              {meal.items.length > 1 && <button onClick={() => { setOpen(null); setMeal((m) => Object.assign({}, m, { items: m.items.filter((_, j) => j !== i) })); }} style={{ background: "none", border: "none", color: "#dc2626", fontSize: 14, fontWeight: 700, padding: "12px 0 0", minHeight: 40 }}>Remove This Item</button>}
            </div>
          )}
        </div>
      ))}
      {meal.items.length < 20 && <button onClick={() => { setMeal((m) => Object.assign({}, m, { items: m.items.concat([BLANK]) })); setOpen(meal.items.length); }} style={{ width: "100%", background: "none", border: "none", color: ACCENT, fontSize: 14.5, fontWeight: 700, padding: "10px 0", minHeight: 44 }}>+ Add an Item</button>}
    </Sheet>
  );
}
