// Weekly leaderboards with friends: the card on Home and the full screen.
import { useState, useEffect } from "react";
import { cardStyle } from "../ui/theme";
import { Segmented } from "../ui/components";
import { Sheet, Spinner, ghostBtn, body, h2, INK, MUTED, FAINT, ACCENT } from "../ui/form";
import { loadBoard } from "../services/friends";
import { BOARDS, mondayStr, rank, topThree, winners } from "../lib/leaderboard";
import { defaultUnits, dayStr, shiftDate } from "../lib/dates";
import { prettyShort } from "../lib/format";
import { Avatar } from "./Social";

const MEDAL = { 1: ["#fef3c7", "#b45309"], 2: ["#e8edf4", "#475569"], 3: ["#fde8d7", "#9a4a12"] };
const peopleOf = (st) => { const m = {}; st.friends.forEach((f) => { m[f.user_id] = f; }); if (st.me) m[st.me.user_id] = st.me; return m; };

function Row(props) {
  const { r, big } = props;
  const [bg, fg] = MEDAL[r.place] || ["transparent", FAINT];
  return (
    <button onClick={props.onClick} style={{ width: "100%", display: "flex", alignItems: "center", gap: 11, background: r.me ? "#f0f5ff" : "none", border: "none", borderRadius: 13, padding: "8px 10px", minHeight: big ? 60 : 52, textAlign: "left", color: INK }}>
      <span aria-label={r.place ? "Place " + r.place : "No place yet"} style={{ width: 28, height: 28, borderRadius: "50%", background: bg, color: fg, fontSize: 14, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{r.place || "–"}</span>
      <Avatar person={r.person} size={big ? 40 : 34} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.me ? "You" : "@" + r.person.username}</span>
        {(r.sub || !r.place) && <span style={{ display: "block", fontSize: 12.5, color: FAINT, marginTop: 1 }}>{r.place ? r.sub : "Nothing yet"}</span>}
      </span>
      <span style={{ fontSize: big ? 21 : 18, fontWeight: 800, letterSpacing: "-.01em", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: r.place ? INK : "#c3cad5" }}>{r.text}</span>
    </button>
  );
}

/** On Home, above the feed. Nothing shows until they have a friend. */
export function BoardCard(props) {
  const { social, version } = props;
  const st = social.state;
  const [data, setData] = useState(null); // { now, before }
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const has = st.friends.length > 0;
  const load = () => {
    setFailed(false);
    Promise.all([loadBoard(mondayStr()), loadBoard(mondayStr(1))]).then(([now, before]) => setData({ now, before })).catch((e) => { console.warn("leaderboard", e); setFailed(true); });
  };
  useEffect(() => { if (has) load(); }, [has, st.friends.length, version]);
  if (!has || !st.me) return null;
  const people = peopleOf(st), units = defaultUnits(), me = st.me.user_id;
  const list = data ? rank(data.now, "workouts", people, me, units) : [];
  const won = data ? winners(rank(data.before, "workouts", people, me, units)) : null;
  return (
    <>
      <div style={Object.assign({}, cardStyle, { padding: "16px 8px 10px", marginBottom: 20 })}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 10px 6px" }}>
          <span style={{ fontSize: 17, fontWeight: 800 }}>Leaderboard</span>
          <button onClick={() => setOpen(true)} style={{ background: "none", border: "none", color: ACCENT, fontSize: 14, fontWeight: 700, minHeight: 36, padding: "0 0 0 12px" }}>See All</button>
        </div>
        {!data && !failed && <div style={{ padding: 24 }}><Spinner /></div>}
        {!data && failed && <div style={{ padding: "4px 10px 8px" }}><p style={Object.assign({}, body, { marginBottom: 10 })}>Couldn't load the leaderboard.</p><button onClick={load} style={ghostBtn}>Try Again</button></div>}
        {data && topThree(list).map((r) => <Row key={r.person.user_id} r={r} onClick={() => social.openProfile(r.person)} />)}
        {won && <div style={{ fontSize: 13, color: MUTED, padding: "8px 10px 4px" }}>Last week: <b style={{ color: INK }}>{won.text}</b>, {won.score} {won.score === "1" ? "workout" : "workouts"}</div>}
      </div>
      {open && <BoardSheet social={social} onClose={() => setOpen(false)} />}
    </>
  );
}

const ABOUT = {
  workouts: "Lifts and runs. Each counts once a day.",
  distance: "Every run, recorded or logged.",
  weeks: "Weeks in a row with any training.",
};

export function BoardSheet(props) {
  const { social } = props;
  const st = social.state;
  const [board, setBoard] = useState("workouts");
  const [back, setBack] = useState(0);
  const [data, setData] = useState({}); // weeks already loaded
  const [failed, setFailed] = useState(false);
  const week = board === "weeks" ? 0 : back;
  const load = () => { setFailed(false); loadBoard(mondayStr(week)).then((r) => setData((d) => Object.assign({}, d, { [week]: r }))).catch((e) => { console.warn("leaderboard", e); setFailed(true); }); };
  useEffect(() => { if (!data[week]) load(); }, [week]);
  const list = data[week] && st.me ? rank(data[week], board, peopleOf(st), st.me.user_id, defaultUnits()) : null;
  const mon = mondayStr(week), end = shiftDate(mon, 6);
  const left = Math.round((new Date(end + "T12:00") - new Date(dayStr() + "T12:00")) / 864e5) + 1;
  const when = board === "weeks" ? "" : week === 0 ? (left === 1 ? "Last day" : left + " days left") : prettyShort(mon) + " to " + prettyShort(end);
  return (
    <Sheet title="Leaderboard" onClose={props.onClose} scrollKey={board + week} footer={<button onClick={social.invite} style={ghostBtn}>Invite Friends</button>}>
      <Segmented options={BOARDS} value={board} onChange={setBoard} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 40, marginBottom: 6, padding: "0 4px" }}>
        {board === "weeks" ? <span style={h2}>Active Weeks</span> : (
          <span style={{ display: "flex", gap: 6 }}>
            {["This Week", "Last Week"].map((l, i) => <button key={l} aria-pressed={back === i} onClick={() => setBack(i)} style={{ border: "none", borderRadius: 18, minHeight: 36, padding: "0 13px", fontSize: 13.5, fontWeight: 700, background: back === i ? INK : "#eef1f5", color: back === i ? "#fff" : MUTED }}>{l}</button>)}
          </span>
        )}
        <span style={{ fontSize: 13, color: FAINT, fontWeight: 600, whiteSpace: "nowrap" }}>{when}</span>
      </div>
      {!list && !failed && <div style={{ padding: 40 }}><Spinner /></div>}
      {!list && failed && <div style={{ textAlign: "center", padding: "20px 0" }}><p style={Object.assign({}, body, { marginBottom: 14 })}>Couldn't load the leaderboard.</p><button onClick={load} style={ghostBtn}>Try Again</button></div>}
      {list && list.map((r) => <Row key={r.person.user_id} r={r} big onClick={() => social.openProfile(r.person)} />)}
      {list && <p style={Object.assign({}, body, { fontSize: 13, color: FAINT, textAlign: "center", margin: "14px 0 4px" })}>{ABOUT[board]}</p>}
      {list && <button onClick={social.openPrivacy} style={{ display: "block", margin: "0 auto", background: "none", border: "none", color: MUTED, fontSize: 13, fontWeight: 700, minHeight: 40 }}>Choose What Friends See</button>}
    </Sheet>
  );
}
