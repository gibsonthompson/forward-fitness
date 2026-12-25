// First-time setup, and "My Goals" later on. Its answers build the workouts, the week, the food
// targets and the order of the Home screen. The rules are in src/lib/onboarding.js and nutrition.js.
import { useState, useRef, useEffect } from "react";
import { shadowSm, shadowPrimary, BORDER, primaryBtn, xBtn, labelStyle } from "../ui/theme";
import { useScrollLock } from "../ui/confirm";
import { ACCENT, INK, MUTED, FAINT, body, ghostBtn, Choice, Grid, NumField, Toggle } from "../ui/form";
import { GOALS, goalLabel, buildProgram, homeOrder } from "../lib/onboarding";
import { foodTargets, proteinFor } from "../lib/nutrition";
import { findEx } from "../data/exercises";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LEVELS = [
  { id: "new", label: "New to Lifting", sub: "Less than 6 months, or coming back after years off" },
  { id: "some", label: "Some Experience", sub: "You know the main lifts and train most weeks" },
  { id: "experienced", label: "Experienced", sub: "Years of steady training" },
];
const GEAR = [
  { id: "gym", label: "Full Gym", sub: "Machines, cables, barbells and dumbbells" },
  { id: "barbell", label: "Home Barbell Setup", sub: "Rack, bench, barbell and plates" },
  { id: "dumbbells", label: "Dumbbells Only", sub: "Dumbbells and a bench or sturdy surface" },
];

function DayPicker(props) {
  const toggle = (d) => props.onChange(props.value.includes(d) ? props.value.filter((x) => x !== d) : props.value.concat([d]).sort((a, b) => a - b));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: 6 }}>
      {DAYS.map((d, i) => {
        const on = props.value.includes(i);
        const off = !on && props.max && props.value.length >= props.max;
        return <button key={d} type="button" aria-pressed={on} disabled={off} onClick={() => toggle(i)} style={{ minHeight: 52, padding: 0, borderRadius: 14, border: "1.5px solid " + (on ? props.color : BORDER), background: on ? props.color : "#fff", color: on ? "#fff" : off ? "#c7ccd4" : INK, fontSize: 13, fontWeight: 700 }}>{d}</button>;
      })}
    </div>
  );
}

const list = (days) => days.map((d) => DAYS[d]).join(", ");

export default function Onboarding(props) {
  const { first, answers: a0, hasWorkouts } = props;
  useScrollLock(true);
  const [step, setStep] = useState(0);
  const [goals, setGoals] = useState(a0.goals || []);
  const [level, setLevel] = useState(a0.level || null);
  const [equipment, setEquipment] = useState(a0.equipment || null);
  const [liftDays, setLiftDays] = useState(a0.liftDays || []);
  const [runDays, setRunDays] = useState(a0.runDays || []);
  const [sex, setSex] = useState(a0.sex || null);
  const [age, setAge] = useState(a0.age ? String(a0.age) : "");
  const [ft, setFt] = useState(a0.heightIn ? String(Math.floor(a0.heightIn / 12)) : "");
  const [inch, setInch] = useState(a0.heightIn ? String(a0.heightIn % 12) : "");
  const [weight, setWeight] = useState(a0.weight ? String(a0.weight) : "");
  const [replace, setReplace] = useState(!hasWorkouts);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [step]);
  useEffect(() => { setErr(""); }, [step, goals, level, equipment, liftDays, runDays, age, ft, inch, weight]);

  // Order of tapping is the order of importance. Tapping one again removes it.
  const pick = (id) => setGoals((g) => (g.includes(id) ? g.filter((x) => x !== id) : g.length < 3 ? g.concat([id]) : g));

  const heightIn = ft !== "" ? (Number(ft) || 0) * 12 + (Number(inch) || 0) : 0;
  const targets = foodTargets({ sex: sex || "unsaid", age, heightIn, weightLb: weight, sessions: liftDays.length + runDays.length, goals });
  const w = Number(weight);
  const protein = targets ? targets.proteinG : w >= 70 && w <= 700 ? proteinFor(w, goals) : null;
  // Built once per visit to the last step, so the preview is exactly what gets saved.
  const [program, setProgram] = useState(null);

  function next() {
    if (step === 0 && !goals.length) return setErr("Pick at least one goal.");
    if (step === 1 && !level) return setErr("Pick the one that fits you best.");
    if (step === 1 && !equipment) return setErr("Pick what you train with.");
    if (step === 2 && !liftDays.length && !runDays.length) return setErr("Pick at least one day to train.");
    if (step === 3) {
      const some = age || ft || weight;
      if (weight && !(w >= 70 && w <= 700)) return setErr("Check your weight. It should be in pounds.");
      if (age && !(Number(age) >= 13 && Number(age) <= 100)) return setErr("Check your age. You need to be 13 or older.");
      if (ft && !(heightIn >= 48 && heightIn <= 90)) return setErr("Check your height, in feet and inches.");
      if (some && !(age && ft && weight)) return setErr("Fill in all three, or clear them and skip this step.");
      setProgram(buildProgram({ liftDays, equipment, goals, level }));
    }
    setErr("");
    setStep(step + 1);
  }

  async function finish(then) {
    if (busy) return;
    setBusy(true);
    const patch = { goals, level, equipment, liftDays, runDays, onboardedAt: new Date().toISOString() };
    if (sex) patch.sex = sex;
    if (age) patch.age = Number(age);
    if (heightIn) patch.heightIn = heightIn;
    if (w >= 70 && w <= 700) patch.weight = w;
    if (targets) Object.assign(patch, { calorieTarget: targets.calories, proteinTarget: targets.proteinG, carbTarget: targets.carbsG, fatTarget: targets.fatG });
    else if (protein) patch.proteinTarget = protein;
    if (program && replace) Object.assign(patch, { activeSplits: program.splits, weekSchedule: program.schedule });
    const ok = await props.onDone(patch, then);
    if (!ok) { setBusy(false); setErr("That didn't save. Check your connection and try again."); }
  }

  const TITLES = [
    ["What Matters Most to You?", "Pick up to three. Your first pick gets top priority."],
    ["Where Are You Starting From?", "This sets your workouts and how hard they begin."],
    ["Which Days Can You Train?", "Pick what you can really keep up. You can change it any time."],
    ["Fuel for Your Training", "Used for your calorie and protein targets. Only you can see it. You can skip this."],
    [first ? "Your Plan Is Ready" : "Your Updated Plan", "Everything here can be changed later."],
  ];
  const last = step === TITLES.length - 1;
  const area = homeOrder(goals)[0];
  const row = { display: "flex", gap: 12, alignItems: "flex-start", padding: "14px 0", borderTop: "1px solid #f3f4f6" };

  return (
    <div role="dialog" aria-label={first ? "Set up your plan" : "My goals"} style={{ position: "fixed", inset: 0, zIndex: 190, background: "#f5f7fa", display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 520, display: "flex", flexDirection: "column", height: "var(--vv-h, 100dvh)", paddingTop: "env(safe-area-inset-top)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 20px 10px" }}>
          {step > 0 ? (
            <button onClick={() => setStep(step - 1)} aria-label="Back" style={Object.assign({}, xBtn, { background: "#fff", border: "1px solid " + BORDER, width: 40, height: 40 })}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg></button>
          ) : <span style={{ width: 40, height: 40 }} />}
          <div style={{ flex: 1, display: "flex", gap: 5 }}>{TITLES.map((_, i) => <span key={i} style={{ flex: 1, height: 5, borderRadius: 5, background: i <= step ? ACCENT : "#dfe5ee", transition: "background .3s" }} />)}</div>
          <button onClick={props.onSkip} style={{ background: "none", border: "none", color: MUTED, fontSize: 14.5, fontWeight: 600, minWidth: 40, minHeight: 40, padding: 0 }}>{first ? "Skip" : "Close"}</button>
        </div>

        <div ref={scroller} style={{ flex: 1, overflowY: "auto", padding: "10px 20px 24px", WebkitOverflowScrolling: "touch" }}>
          <h2 style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-.02em", lineHeight: 1.12, margin: "0 0 8px", textWrap: "balance" }}>{TITLES[step][0]}</h2>
          <p style={Object.assign({}, body, { fontSize: 15.5, marginBottom: 22 })}>{TITLES[step][1]}</p>

          {step === 0 && (
            <Grid>
              {GOALS.map((g) => {
                const n = goals.indexOf(g.id);
                const on = n >= 0;
                return (
                  <button key={g.id} type="button" aria-pressed={on} onClick={() => pick(g.id)} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", minHeight: 112, borderRadius: 18, padding: "16px 14px", background: on ? "#f0f5ff" : "#fff", border: "1.5px solid " + (on ? ACCENT : BORDER), boxShadow: on ? "0 0 0 3px rgba(26,115,232,.12)" : shadowSm, color: INK, opacity: !on && goals.length >= 3 ? 0.55 : 1 }}>
                    <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, borderRadius: "50%", background: on ? ACCENT : "#eef1f5", color: "#fff", fontSize: 14, fontWeight: 800, marginBottom: 12 }}>{on ? n + 1 : ""}</span>
                    <span style={{ display: "block", fontSize: 16, fontWeight: 800, color: on ? ACCENT : INK }}>{g.label}</span>
                    <span style={{ display: "block", fontSize: 13, color: MUTED, marginTop: 3, lineHeight: 1.35, textWrap: "balance" }}>{g.sub}</span>
                  </button>
                );
              })}
            </Grid>
          )}

          {step === 1 && (
            <div>
              <div style={labelStyle}>Your Experience</div>
              <div style={{ display: "grid", gap: 8 }}>{LEVELS.map((l) => <Choice key={l.id} label={l.label} sub={l.sub} selected={level === l.id} onClick={() => setLevel(l.id)} />)}</div>
              <div style={Object.assign({}, labelStyle, { marginTop: 24 })}>What You Train With</div>
              <div style={{ display: "grid", gap: 8 }}>{GEAR.map((g) => <Choice key={g.id} label={g.label} sub={g.sub} selected={equipment === g.id} onClick={() => setEquipment(g.id)} />)}</div>
            </div>
          )}

          {step === 2 && (
            <div>
              <div style={Object.assign({}, labelStyle, { display: "flex", justifyContent: "space-between" })}><span>Lifting Days</span><span>{liftDays.length ? liftDays.length + " a week" : "None"}</span></div>
              <DayPicker value={liftDays} onChange={setLiftDays} color={ACCENT} max={6} />
              <div style={Object.assign({}, labelStyle, { display: "flex", justifyContent: "space-between", marginTop: 28 })}><span>Running Days</span><span>{runDays.length ? runDays.length + " a week" : "None"}</span></div>
              <DayPicker value={runDays} onChange={setRunDays} color="#ea580c" max={6} />
              <p style={Object.assign({}, body, { fontSize: 13.5, marginTop: 18 })}>{level === "new" && liftDays.length > 4 ? "Three or four lifting days is plenty at the start. You grow between workouts, not during them." : "Leave at least one full day for rest. Lifting and running on the same day is fine."}</p>
            </div>
          )}

          {step === 3 && (
            <div>
              <Grid>
                <NumField label="Age" value={age} onChange={setAge} placeholder="28" />
                <NumField label="Weight" value={weight} onChange={setWeight} placeholder="180" suffix="lb" decimal />
                <NumField label="Height" value={ft} onChange={setFt} placeholder="5" suffix="ft" />
                <NumField label="And Inches" value={inch} onChange={setInch} placeholder="10" suffix="in" />
              </Grid>
              <div style={Object.assign({}, labelStyle, { margin: "22px 0 4px" })}>Sex</div>
              <p style={Object.assign({}, body, { fontSize: 13, marginBottom: 10 })}>The calorie formula uses this. If you'd rather not say, we use the middle.</p>
              <Grid cols={3} gap={8}>{[["male", "Male"], ["female", "Female"], ["unsaid", "Prefer Not to Say"]].map(([id, l]) => <Choice key={id} compact center label={l} selected={sex === id} onClick={() => setSex(id)} />)}</Grid>
              {targets && (
                <div style={{ marginTop: 22, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 18, padding: 18 }}>
                  <div style={{ display: "flex", gap: 26 }}>
                    <span><span style={{ display: "block", fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>{targets.calories.toLocaleString()}</span><span style={{ fontSize: 13, color: MUTED }}>calories a day</span></span>
                    <span><span style={{ display: "block", fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>{targets.proteinG} g</span><span style={{ fontSize: 13, color: MUTED }}>protein a day</span></span>
                  </div>
                  <p style={Object.assign({}, body, { fontSize: 13.5, marginTop: 10 })}>{targets.note}</p>
                </div>
              )}
              <p style={Object.assign({}, body, { fontSize: 12.5, color: FAINT, marginTop: 14 })}>These are estimates for healthy adults, not medical advice. If you're pregnant, have a health condition or a history of disordered eating, talk to a professional first.</p>
            </div>
          )}

          {last && (
            <div>
              <div style={{ background: "linear-gradient(150deg,#1a73e8,#0c47b7)", color: "#fff", borderRadius: 20, padding: 20, boxShadow: shadowPrimary, marginBottom: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 600, opacity: 0.85 }}>Top Priority</div>
                <div style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}>{goalLabel(goals[0])}</div>
                {goals.length > 1 && <div style={{ fontSize: 14, opacity: 0.88, marginTop: 4 }}>Then {goals.slice(1).map((g) => goalLabel(g).toLowerCase()).join(", then ")}</div>}
              </div>
              <div style={{ background: "#fff", border: "1px solid " + BORDER, borderRadius: 20, padding: "4px 18px", boxShadow: shadowSm }}>
                <div style={Object.assign({}, row, { borderTop: "none" })}>
                  <Dot color={ACCENT} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 16, fontWeight: 800 }}>{program ? program.name : "No Lifting Days"}</div>
                    <div style={{ fontSize: 14, color: MUTED, marginTop: 2 }}>{program ? list(liftDays) : "Add some any time from the Lift tab."}</div>
                    {program && (
                      <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                        {program.splits.map((s) => <div key={s.id} style={{ background: "#f7f9fc", borderRadius: 12, padding: "10px 12px" }}><div style={{ fontSize: 14, fontWeight: 700 }}>{s.name}</div><div style={{ fontSize: 13, color: MUTED, marginTop: 2, lineHeight: 1.45 }}>{s.exercises.map((id) => (findEx(id) || {}).name).join(", ")}</div></div>)}
                      </div>
                    )}
                  </div>
                </div>
                <div style={row}>
                  <Dot color="#ea580c" />
                  <div><div style={{ fontSize: 16, fontWeight: 800 }}>{runDays.length ? runDays.length + (runDays.length === 1 ? " Run a Week" : " Runs a Week") : "No Running Days"}</div><div style={{ fontSize: 14, color: MUTED, marginTop: 2 }}>{runDays.length ? list(runDays) + ". Set a race goal and your coach builds the plan." : "Record a run any time from the Run tab."}</div></div>
                </div>
                <div style={row}>
                  <Dot color="#16a34a" />
                  <div><div style={{ fontSize: 16, fontWeight: 800 }}>{targets ? targets.calories.toLocaleString() + " Calories, " + targets.proteinG + " g Protein" : protein ? protein + " g Protein a Day" : "No Food Targets Yet"}</div><div style={{ fontSize: 14, color: MUTED, marginTop: 2 }}>{targets || protein ? "Snap a photo of a meal to log it." : "Set them any time from the Food tab."}</div></div>
                </div>
              </div>
              {hasWorkouts && program && <div style={{ background: "#fff", border: "1px solid " + BORDER, borderRadius: 20, padding: "2px 18px", marginTop: 12 }}><Toggle label="Replace My Workouts With This Plan" sub={replace ? "Your current workouts and week are swapped for this plan. Your history stays." : "Your current workouts and week stay as they are."} on={replace} onChange={setReplace} /></div>}
            </div>
          )}
        </div>

        <div style={{ padding: "12px 20px calc(14px + env(safe-area-inset-bottom))", background: "#f5f7fa" }}>
          {err && <div role="alert" style={{ color: "#dc2626", fontSize: 14, fontWeight: 600, marginBottom: 10 }}>{err}</div>}
          {!last && <button onClick={next} style={primaryBtn}>{step === 3 && !age && !ft && !weight ? "Skip This Step" : "Continue"}</button>}
          {last && <button onClick={() => finish(null)} disabled={busy} style={Object.assign({}, primaryBtn, { opacity: busy ? 0.7 : 1 })}>{busy ? "Saving..." : first ? "Start Training" : "Save My Goals"}</button>}
          {last && first && runDays.length > 0 && <button onClick={() => finish("runGoal")} disabled={busy} style={Object.assign({}, ghostBtn, { marginTop: 8 })}>{area === "run" ? "Set My Race Goal Now" : "Set a Race Goal First"}</button>}
        </div>
      </div>
    </div>
  );
}

function Dot(props) {
  return <span style={{ width: 10, height: 10, borderRadius: "50%", background: props.color, flexShrink: 0, marginTop: 6 }} />;
}
