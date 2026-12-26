// Home: what to do today, one tap to start it, then what friends have been up to.
import { useState, useEffect } from "react";
import { cardStyle, shadowSm, shadowPrimary, BORDER } from "../ui/theme";
import { ACCENT, INK, MUTED } from "../ui/form";
import { homeOrder } from "../lib/onboarding";
import { totals } from "../lib/nutrition";
import { dayStr, defaultUnits } from "../lib/dates";
import { KM_PER_MI } from "../lib/running";
import { loadFood } from "../services/food";
import { loadRunningOrCopy } from "../services/running";
import { FriendsFeed } from "./Social";
import { CalorieRing, CameraIcon } from "./FoodTab";
import { RunIcon, TYPE_LABEL, sessionSummary } from "./RunTab";

const ORANGE = "#ea580c", GREEN = "#16a34a";
const LOOK = {
  lift: { bg: "linear-gradient(140deg,#1a73e8,#0c47b7)", color: ACCENT, soft: "#eaf2fe", shadow: shadowPrimary },
  run: { bg: "linear-gradient(140deg,#f97316,#c2410c)", color: ORANGE, soft: "#fff1e6", shadow: "0 2px 6px rgba(234,88,12,.25), 0 8px 20px rgba(234,88,12,.2)" },
  food: { bg: "linear-gradient(140deg,#22b45a,#15803d)", color: GREEN, soft: "#e9f9ef", shadow: "0 2px 6px rgba(22,163,74,.25), 0 8px 20px rgba(22,163,74,.2)" },
};
const LiftIcon = (p) => <svg width={p.size || 22} height={p.size || 22} viewBox="0 0 24 24" fill="none" stroke={p.color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 7v10M17.5 7v10M3 9.5v5M21 9.5v5M6.5 12h11" /></svg>;
const ICON = { lift: LiftIcon, run: RunIcon, food: CameraIcon };

function BigCard(props) {
  const L = LOOK[props.area], Icon = ICON[props.area];
  return (
    <div style={{ background: L.bg, boxShadow: L.shadow, color: "#fff", borderRadius: 24, padding: 22, marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, opacity: 0.88 }}>{props.eyebrow}</div>
          <div style={{ fontSize: 29, fontWeight: 800, letterSpacing: "-.02em", lineHeight: 1.12, marginTop: 5, textWrap: "balance" }}>{props.title}</div>
          {props.sub && <div style={{ fontSize: 14.5, opacity: 0.9, marginTop: 6, lineHeight: 1.4, textWrap: "balance" }}>{props.sub}</div>}
        </div>
        {props.right || <span style={{ width: 48, height: 48, borderRadius: 16, background: "rgba(255,255,255,.18)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon size={24} color="#fff" /></span>}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
        <button onClick={props.onAction} style={{ flex: 1, background: "#fff", color: L.color, border: "none", borderRadius: 14, minHeight: 52, padding: "0 12px", fontSize: 16.5, fontWeight: 800 }}>{props.action}</button>
        {props.second && <button onClick={props.onSecond} style={{ background: "rgba(255,255,255,.18)", color: "#fff", border: "none", borderRadius: 14, minHeight: 52, padding: "0 16px", fontSize: 15, fontWeight: 700 }}>{props.second}</button>}
      </div>
    </div>
  );
}

function SmallCard(props) {
  const L = LOOK[props.area], Icon = ICON[props.area];
  return (
    <div style={{ background: "#fff", border: "1px solid " + BORDER, borderRadius: 20, padding: 15, boxShadow: shadowSm, display: "flex", flexDirection: "column", minWidth: 0 }}>
      <button onClick={props.onOpen} style={{ background: "none", border: "none", padding: 0, textAlign: "left", color: INK, flex: 1, display: "block", width: "100%" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 30, height: 30, borderRadius: 10, background: L.soft, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon size={17} color={L.color} /></span><span style={{ fontSize: 13, fontWeight: 700, color: MUTED }}>{props.eyebrow}</span></span>
        <span style={{ display: "block", fontSize: 18, fontWeight: 800, letterSpacing: "-.01em", lineHeight: 1.2, marginTop: 11, textWrap: "balance" }}>{props.title}</span>
        {props.sub && <span style={{ display: "block", fontSize: 13, color: MUTED, marginTop: 3, lineHeight: 1.35 }}>{props.sub}</span>}
      </button>
      <button onClick={props.onAction} style={{ marginTop: 13, width: "100%", background: L.soft, color: L.color, border: "none", borderRadius: 12, minHeight: 44, padding: "0 6px", fontSize: 14, fontWeight: 800 }}>{props.action}</button>
    </div>
  );
}

export default function HomeTab(props) {
  const { profile, workouts, splits, weekSchedule, draft, runDraft, capture, version, social, go } = props;
  const today = dayStr();
  const now = new Date();
  const [running, setRunning] = useState(null);
  const [food, setFood] = useState(null);
  const [foodOff, setFoodOff] = useState(false); // couldn't load, which isn't the same as nothing eaten
  useEffect(() => { let on = true; const show = (r) => { if (on) setRunning(r); }; loadRunningOrCopy(props.userId, show).then(show).catch(() => {}); return () => { on = false; }; }, [props.runVersion]);
  useEffect(() => { let on = true; loadFood(today).then((r) => { if (on) { setFood(r); setFoodOff(false); } }).catch(() => { if (on) setFoodOff(true); }); return () => { on = false; }; }, [version, today]);

  const day = (now.getDay() + 6) % 7;
  const val = (weekSchedule || [])[day];
  const split = val && val !== "rest" ? splits.find((s) => s.id === val) : null;
  const liftedToday = workouts.some((w) => w.date === today);
  const units = (running && running.goal && running.goal.setup && running.goal.setup.units) || defaultUnits();
  const dist = (m) => (m / 1000 / (units === "mi" ? KM_PER_MI : 1)).toFixed(1).replace(/\.0$/, "") + " " + units;
  const sessions = running ? running.sessions.filter((s) => s.date === today && s.type !== "strength" && s.status !== "skipped") : [];
  const planned = sessions.find((s) => s.status === "planned");
  const ranToday = running ? running.runs.filter((r) => r.date === today) : [];
  const runDay = (profile.runDays || []).includes(day);
  const t = totals(food);

  const order = homeOrder(profile.goals);
  const due = { lift: !!draft || (!!split && !liftedToday), run: !!runDraft || !!planned || (runDay && !ranToday.length && running && !running.plan), food: false };
  // The big card is today's training. On a day with nothing planned, it's their top goal.
  const main = order.find((a) => (a === "lift" ? draft : a === "run" ? runDraft : false)) || order.find((a) => due[a]) || order[0];
  const rest = order.filter((a) => a !== main);

  const count = split ? (split.exercises || []).length : 0;
  const lift = draft
    ? { eyebrow: "In Progress", title: draft.name, sub: draft.sub, action: "Resume Workout", onAction: () => go("workout") }
    : split && !liftedToday
      ? { eyebrow: "Today's Workout", title: split.name, sub: count ? count + (count === 1 ? " exercise" : " exercises") : "No exercises yet", action: "Start Workout", onAction: () => go("workout", { type: "split", split }), second: "Change", onSecond: () => go("workout", { type: "choose" }) }
      : { eyebrow: "Lifting", title: liftedToday ? "Workout Done" : val === "rest" ? "Rest Day" : "Nothing Planned", sub: liftedToday ? "Nice work today." : val === "rest" ? "Train anyway if you like." : "Pick any workout.", action: "Choose Workout", onAction: () => go("workout", { type: "choose" }) };
  const run = runDraft
    ? { eyebrow: "In Progress", title: "Your Run", sub: dist(runDraft.track.distanceM) + " so far", action: "Resume Run", onAction: () => go("run", { type: "live" }) }
    : planned
      ? { eyebrow: "Today's Run", title: TYPE_LABEL[planned.type] + (planned.distance_m ? ", " + dist(Number(planned.distance_m)) : ""), sub: sessionSummary(planned, units), action: "Start Run", onAction: () => go("run", { type: "live" }), second: "Log It", onSecond: () => go("run", { type: "log", sessionId: planned.id }) }
      : ranToday.length
        ? { eyebrow: "Running", title: dist(ranToday.reduce((s, r) => s + Number(r.distance_m), 0)) + " Done", sub: "Good run today.", action: "Run Again", onAction: () => go("run", { type: "live" }) }
        : { eyebrow: "Running", title: running && running.plan ? "No Run Today" : runDay ? "Run Day" : "Go for a Run", sub: running && running.plan ? "Your plan has you resting." : "Record it with GPS.", action: "Start Run", onAction: () => go("run", { type: "live" }) };
  const cal = profile.calorieTarget;
  const eat = {
    eyebrow: "Food", title: foodOff && !food ? "Your Meals" : t.calories.toLocaleString() + (cal ? " / " + cal.toLocaleString() : "") + " cal",
    sub: foodOff && !food ? "Shows when you're online." : t.protein + (profile.proteinTarget ? " of " + profile.proteinTarget : "") + " g protein", action: "Snap a Meal", onAction: () => capture.current.snap(),
  };
  const cards = { lift, run, food: eat };
  const small = { lift: Object.assign({}, lift), run: Object.assign({}, run), food: eat };
  if (small.lift.eyebrow === "Today's Workout") small.lift.eyebrow = "Lifting";
  if (small.run.eyebrow === "Today's Run") { small.run.eyebrow = "Running"; small.run.sub = null; }

  const name = social.state.me ? social.state.me.username : "";
  const h = now.getHours();
  return (
    <div>
      <div style={{ margin: "2px 2px 16px" }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: MUTED }}>{now.toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric" })}</div>
        <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.02em", marginTop: 2, overflowWrap: "anywhere" }}>{(h < 4 ? "Up Late" : h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening") + (name ? ", " + name : "")}</div>
      </div>

      <BigCard area={main} {...cards[main]} right={main === "food" && cal ? <CalorieRing eaten={t.calories} target={cal} size={84} color="#fff" track="rgba(255,255,255,.25)" light /> : null} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 26 }}>
        {rest.map((a) => <SmallCard key={a} area={a} {...small[a]} onOpen={() => go(a === "lift" ? "workout" : a)} />)}
      </div>

      {props.healthRuns.length > 0 && (
        <button onClick={() => go("run")} style={Object.assign({}, cardStyle, { width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 12, marginBottom: 26, color: INK })}>
          <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 800 }}>{props.healthRuns.length === 1 ? "New Run, " + dist(props.healthRuns[0].distanceM) : props.healthRuns.length + " New Runs"}</span><span style={{ display: "block", fontSize: 13.5, color: MUTED, marginTop: 2, lineHeight: 1.4 }}>Tell your coach how it felt.</span></span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#c7ccd4" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
        </button>
      )}

      {!profile.goals && props.onGoals && (
        <button onClick={props.onGoals} style={Object.assign({}, cardStyle, { width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 12, marginBottom: 26, color: INK })}>
          <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 800 }}>Tell Us Your Goals</span><span style={{ display: "block", fontSize: 13.5, color: MUTED, marginTop: 2, lineHeight: 1.4 }}>A minute of questions sets your priorities and food targets.</span></span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#c7ccd4" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
        </button>
      )}

      <h2 style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-.01em", margin: "0 2px 12px" }}>Friends</h2>
      <FriendsFeed social={social} version={workouts.length + "-" + props.runVersion} />
    </div>
  );
}
