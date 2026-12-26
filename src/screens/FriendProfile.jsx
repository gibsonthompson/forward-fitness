// One person: their totals, training calendar, records, how you compare, and what they've posted.
// Your own shows what friends see.
import { useState, useEffect } from "react";
import { primaryBtn, fieldStyle } from "../ui/theme";
import { appConfirm } from "../ui/confirm";
import { Sheet, Spinner, Choice, Grid, ghostBtn, body, h2, INK, MUTED, FAINT, ACCENT } from "../ui/form";
import { findEx } from "../data/exercises";
import { loadStats, blockPerson, sendReport } from "../services/friends";
import { mondayStr, distText, sharedLifts, calendar } from "../lib/leaderboard";
import { defaultUnits, dayStr } from "../lib/dates";
import { prettyShort } from "../lib/format";
import { Avatar, PostCard, PostSheet } from "./Social";

const nameOf = (id) => { const e = findEx(id); return e && !e.custom ? e.name : null; };
const setText = (l) => Number(l.weight) + " × " + Number(l.reps);
const block = { marginTop: 24 };

function Calendar(props) {
  const weeks = calendar(props.days, mondayStr(), dayStr());
  const color = (d) => (d.lift && d.run ? "linear-gradient(135deg,#1a73e8 50%,#f97316 50%)" : d.lift ? "#1a73e8" : d.run ? "#f97316" : d.future ? "transparent" : "#eef1f5");
  const key = (bg, l) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 11, height: 11, borderRadius: 3, background: bg }} />{l}</span>;
  const n = new Set((props.days || []).map((d) => d.date)).size;
  return (
    <div style={block}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}><span style={h2}>Last 12 Weeks</span><span style={{ fontSize: 13, color: FAINT, fontWeight: 600 }}>{n === 1 ? "1 day trained" : n + " days trained"}</span></div>
      <div role="img" aria-label={n + " days trained in the last 12 weeks"} style={{ display: "grid", gridTemplateColumns: "repeat(12,1fr)", gap: 5 }}>
        {weeks.map((w, i) => <div key={i} style={{ display: "grid", gap: 5 }}>{w.map((d) => <span key={d.date} style={{ aspectRatio: "1", borderRadius: 5, background: color(d), border: d.future ? "1px dashed #e3e8ef" : "none" }} />)}</div>)}
      </div>
      <div style={{ display: "flex", gap: 16, fontSize: 12.5, color: MUTED, marginTop: 10 }}>{key("#1a73e8", "Lifting")}{key("#f97316", "Running")}</div>
    </div>
  );
}

function Versus(props) {
  const [all, setAll] = useState(false);
  const { list, name } = props;
  if (!list.length) return null;
  const ahead = list.filter((x) => Number(x.me.best) > Number(x.them.best)).length;
  const cell = (l, lead, right) => (
    <span style={{ flex: 1, textAlign: right ? "right" : "left", fontSize: 16, fontWeight: 800, color: lead ? INK : FAINT, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{setText(l)}</span>
  );
  return (
    <div style={block}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><span style={h2}>You vs @{name}</span><span style={{ fontSize: 13, color: FAINT, fontWeight: 600, whiteSpace: "nowrap" }}>You lead {ahead} of {list.length}</span></div>
      {(all ? list : list.slice(0, 5)).map((x, i) => {
        const m = Number(x.me.best), t = Number(x.them.best);
        return (
          <div key={x.name} style={{ padding: "11px 0", borderTop: i ? "1px solid #f3f4f6" : "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>{cell(x.me, m >= t)}<span style={{ fontSize: 13, fontWeight: 600, color: MUTED, textAlign: "center", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.name}</span>{cell(x.them, t >= m, true)}</div>
            <div style={{ display: "flex", gap: 3, marginTop: 7 }}><span style={{ flexGrow: m, flexBasis: 0, height: 6, borderRadius: 3, background: m >= t ? ACCENT : "#c9dcf8" }} /><span style={{ flexGrow: t, flexBasis: 0, height: 6, borderRadius: 3, background: t >= m ? "#7c3aed" : "#ddd0f8" }} /></div>
          </div>
        );
      })}
      {list.length > 5 && <button onClick={() => setAll(!all)} style={moreBtn}>{all ? "Show Less" : "Show All " + list.length}</button>}
    </div>
  );
}
const moreBtn = { width: "100%", background: "none", border: "none", color: ACCENT, fontSize: 14, fontWeight: 700, minHeight: 44 };

function Records(props) {
  const [all, setAll] = useState(false);
  const list = props.lifts.map((l) => Object.assign({ label: nameOf(l.id) || l.name }, l)).filter((l) => l.label);
  if (!list.length) return null;
  return (
    <div style={block}>
      <div style={h2}>Best Lifts</div>
      {(all ? list : list.slice(0, 5)).map((l, i) => (
        <div key={l.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 0", borderTop: i ? "1px solid #f3f4f6" : "none" }}>
          <span style={{ minWidth: 0 }}><span style={{ display: "block", fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.label}</span><span style={{ display: "block", fontSize: 12.5, color: FAINT, marginTop: 1 }}>{prettyShort(l.date)}</span></span>
          <span style={{ textAlign: "right", flexShrink: 0 }}><span style={{ display: "block", fontSize: 16, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{setText(l)}</span><span style={{ display: "block", fontSize: 12.5, color: FAINT, marginTop: 1 }}>About {Number(l.best)} lb max</span></span>
        </div>
      ))}
      {list.length > 5 && <button onClick={() => setAll(!all)} style={moreBtn}>{all ? "Show Less" : "Show All " + list.length}</button>}
    </div>
  );
}

const PAGE = 5;
function Posts(props) {
  const { social, person, mine } = props;
  const [posts, setPosts] = useState(null);
  const [size, setSize] = useState(PAGE);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(null);
  const load = () => { setFailed(false); social.loadPostsBy(person.user_id, size).then(setPosts).catch((e) => { console.warn("posts", e); setFailed(true); }); };
  useEffect(load, [size, person.user_id]);
  const like = (id) => setPosts((l) => l.map((p) => (p.id === id ? Object.assign({}, p, { liked: !p.liked, likeCount: p.likeCount + (p.liked ? -1 : 1), likers: p.liked ? p.likers.filter((x) => x !== "you") : ["you"].concat(p.likers) }) : p)));
  return (
    <div style={block}>
      <div style={Object.assign({}, h2, { marginBottom: 10 })}>Posts</div>
      {!posts && !failed && <div style={{ padding: 24 }}><Spinner /></div>}
      {failed && <><p style={Object.assign({}, body, { marginBottom: 10 })}>Couldn't load posts.</p><button onClick={load} style={ghostBtn}>Try Again</button></>}
      {posts && !posts.length && <p style={body}>{mine ? "You haven't posted yet." : "@" + person.username + " hasn't posted yet."}</p>}
      {posts && posts.map((p) => <PostCard key={p.id} post={p} social={social} onLike={() => like(p.id)} onOpen={() => setOpen(p.id)} onDeleted={load} />)}
      {posts && posts.length >= size && <button onClick={() => setSize(size + PAGE)} style={moreBtn}>Show Older Posts</button>}
      {open && <PostSheet postId={open} social={social} onClose={() => { setOpen(null); load(); }} />}
    </div>
  );
}

export default function FriendProfile(props) {
  const { person, social, flash } = props;
  const st = social.state;
  const mine = !!st.me && st.me.user_id === person.user_id;
  const friend = st.friends.find((f) => f.user_id === person.user_id);
  const sent = st.outgoing.find((r) => r.person.user_id === person.user_id);
  const asked = st.incoming.find((r) => r.person.user_id === person.user_id);
  const [stats, setStats] = useState(null); // { them, me }
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const visible = mine || !!friend;
  const units = defaultUnits();

  function load() {
    setFailed(false);
    const mon = mondayStr();
    Promise.all([loadStats(person.user_id, mon), mine || !st.me ? null : loadStats(st.me.user_id, mon).catch(() => null)])
      .then(([them, me]) => setStats({ them, me })).catch((e) => { console.warn("friend", e); setFailed(true); });
  }
  useEffect(() => { if (visible) load(); }, [visible, person.user_id]);

  async function act(fn) { setBusy(true); try { await fn(); } finally { setBusy(false); } }
  async function remove() {
    if (!(await appConfirm({ title: "Remove Friend?", message: "You and @" + person.username + " won't see each other's posts, stats or leaderboards.", confirmLabel: "Remove", danger: true }))) return;
    if (await social.removeFriendship(friend.id)) props.onClose();
  }

  const s = stats && stats.them;
  const tiles = s && !s.hidden ? [[String(s.workouts), s.workouts === 1 ? "Workout" : "Workouts"], [String(s.weeks), s.weeks === 1 ? "Active Week" : "Active Weeks"], [distText(Number(s.metres), units), "Total Run"], [s.longest ? distText(Number(s.longest), units) : "–", "Longest Run"]] : [];
  return (
    <Sheet title={mine ? "What Friends See" : "Profile"} onClose={props.onClose}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 4 }}>
        <Avatar person={person} size={84} />
        <div style={{ fontSize: person.username.length > 20 ? 15 : 22, fontWeight: 800, letterSpacing: "-.01em", marginTop: 10, overflowWrap: "anywhere", textAlign: "center" }}>@{person.username}</div>
        {friend && friend.since && <div style={{ fontSize: 13, color: FAINT, fontWeight: 600, marginTop: 2 }}>Friends since {new Date(friend.since).toLocaleDateString("en", { month: "long", year: "numeric" })}</div>}
      </div>

      {!visible && (
        <div style={{ textAlign: "center", marginTop: 14 }}>
          <p style={Object.assign({}, body, { marginBottom: 16 })}>{sent ? "They haven't answered your request yet." : asked ? "They want to be friends." : "Become friends to see their training."}</p>
          {asked ? <button disabled={busy} onClick={() => act(() => social.acceptRequest(asked.id))} style={primaryBtn}>Accept Request</button>
            : sent ? <button disabled={busy} onClick={() => act(() => social.removeFriendship(sent.id, true))} style={ghostBtn}>Cancel Request</button>
            : <button disabled={busy} onClick={() => act(() => social.sendFriendRequest(person.username))} style={primaryBtn}>Add Friend</button>}
        </div>
      )}

      {visible && !stats && !failed && <div style={{ padding: 40 }}><Spinner /></div>}
      {visible && failed && <div style={{ textAlign: "center", marginTop: 18 }}><p style={Object.assign({}, body, { marginBottom: 12 })}>Couldn't load their stats.</p><button onClick={load} style={ghostBtn}>Try Again</button></div>}
      {s && s.hidden && <p style={Object.assign({}, body, { textAlign: "center", background: "#f7f9fc", borderRadius: 14, padding: 16, marginTop: 16 })}>@{person.username} keeps their stats private.</p>}
      {s && !s.hidden && (
        <>
          <div style={{ marginTop: 18 }}><Grid>{tiles.map(([v, l]) => (
            <div key={l} style={{ background: "#f7f9fc", borderRadius: 14, padding: "12px 16px" }}>
              <div style={{ fontSize: 23, fontWeight: 800, letterSpacing: "-.01em", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{v}</div>
              <div style={{ fontSize: 12.5, color: FAINT, fontWeight: 600, marginTop: 1 }}>{l}</div>
            </div>
          ))}</Grid></div>
          <Calendar days={s.days} />
          {!mine && stats.me && !stats.me.hidden && <Versus name={person.username} list={sharedLifts(stats.me.lifts, s.lifts, nameOf)} />}
          <Records lifts={s.lifts} />
        </>
      )}
      {visible && <Posts social={social} person={person} mine={mine} />}
      {mine && <button onClick={social.openPrivacy} style={Object.assign({}, ghostBtn, { marginTop: 16 })}>Choose What Friends See</button>}
      {!mine && (
        <div style={{ marginTop: 24 }}><Grid cols={friend ? 3 : 2} gap={8}>
          {friend && <button onClick={remove} style={quiet}>Remove</button>}
          <button onClick={() => social.openReport({ kind: "profile", target: person.user_id, person })} style={quiet}>Report</button>
          <button onClick={async () => { if (await askToBlock(person, social, flash)) props.onClose(); }} style={Object.assign({}, quiet, { color: "#dc2626" })}>Block</button>
        </Grid></div>
      )}
    </Sheet>
  );
}
const quiet = Object.assign({}, ghostBtn, { fontSize: 14, minHeight: 46, padding: 10, color: MUTED });

export async function askToBlock(person, social, flash) {
  if (!(await appConfirm({ title: "Block @" + person.username + "?", message: "You won't find each other or see each other's posts and comments. They aren't told.", confirmLabel: "Block", danger: true }))) return false;
  try { await blockPerson(person.user_id); } catch (e) { console.warn("block", e); flash("Couldn't block them. Try again.", "err"); return false; }
  flash("Blocked @" + person.username);
  social.loadSocial(); social.loadFeed(); social.loadNotes();
  return true;
}

const REASONS = [["spam", "Spam"], ["harassment", "Harassment"], ["inappropriate", "Inappropriate"], ["other", "Something Else"]];
/** report: { kind: "post" | "comment" | "profile", target, person } */
export function ReportSheet(props) {
  const { report, social, flash } = props;
  const [reason, setReason] = useState(null);
  const [details, setDetails] = useState("");
  const [state, setState] = useState("form"); // form, sending, sent, error
  async function send() {
    setState("sending");
    try { await sendReport({ kind: report.kind, target: report.target, reason, details: details.trim() }); setState("sent"); }
    catch (e) { console.warn("report", e); setState("error"); }
  }
  if (state === "sent") return (
    <Sheet key="sent" title="Report Sent" onClose={props.onClose} footer={<Grid><button onClick={props.onClose} style={ghostBtn}>Done</button><button onClick={async () => { if (await askToBlock(report.person, social, flash)) props.onBlocked(); }} style={Object.assign({}, ghostBtn, { color: "#dc2626" })}>Block Them</button></Grid>}>
      <p style={Object.assign({}, body, { fontSize: 15 })}>Thanks. We'll look at it. @{report.person.username} isn't told who reported them.</p>
    </Sheet>
  );
  return (
    <Sheet title={report.kind === "post" ? "Report Post" : report.kind === "comment" ? "Report Comment" : "Report @" + report.person.username} onClose={props.onClose} footer={<button disabled={!reason || state === "sending"} onClick={send} style={Object.assign({}, primaryBtn, { opacity: !reason || state === "sending" ? 0.5 : 1 })}>{state === "sending" ? "Sending..." : "Send Report"}</button>}>
      <p style={Object.assign({}, body, { marginBottom: 12 })}>What's wrong with it?</p>
      <Grid gap={8}>{REASONS.map(([id, l]) => <Choice key={id} compact center label={l} selected={reason === id} onClick={() => setReason(id)} />)}</Grid>
      <textarea value={details} onChange={(e) => setDetails(e.target.value.slice(0, 500))} placeholder="Anything else? (optional)" aria-label="More details" rows={3} style={Object.assign({}, fieldStyle, { resize: "none", marginTop: 12 })} />
      {state === "error" && <p role="alert" style={{ color: "#dc2626", fontSize: 14, fontWeight: 600, margin: "12px 0 0" }}>Couldn't send your report. Try again.</p>}
    </Sheet>
  );
}
