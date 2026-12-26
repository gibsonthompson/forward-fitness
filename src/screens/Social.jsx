// Feed, posts, comments, friends and notifications.
import { useState, useEffect, useRef } from "react";
import { BORDER, cardStyle, fieldStyle, labelStyle, closeBtn, overlay, sheet, sheetHead, xBtn } from "../ui/theme";
import { appConfirm } from "../ui/confirm";
import { Sheet, Spinner, Toggle, ghostBtn, MUTED, FAINT, INK, ACCENT } from "../ui/form";
import { cleanUsername } from "../lib/username";
import { fmtVolume, relTime, prettyShort, fmtDur } from "../lib/format";
import { formatClock, formatPace, KM_PER_MI } from "../lib/running";
import { noteText } from "../lib/noteText";
import { alertStatus, askForAlerts } from "../services/alerts";
import { loadBlocks, unblockPerson } from "../services/friends";
import { BoardCard } from "./Leaderboard";

export function Avatar(props) {
  const size = props.size || 40;
  const p = props.person || {};
  const initial = (p.username || "?").charAt(0).toUpperCase();
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: "#1a2332", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", border: props.ring ? "2px solid #fff" : "none" }}>
      {p.avatar ? <img src={p.avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: size * 0.42, fontWeight: 800, color: "#fff" }}>{initial}</span>}
    </div>
  );
}

export function FriendsFeed(props) {
  const social = props.social;
  const [manage, setManage] = useState(false);
  const st = social.state;
  const feed = social.feed;
  const [open, setOpen] = useState(null); // post shown on its own, with comments
  useEffect(() => { social.loadSocial(); social.loadFeed(); }, []);

  return (
    <div>
      {st.incoming.length > 0 && (
        <div style={Object.assign({}, cardStyle, { background: "#f0f5ff", borderColor: "#dbe9fd" })}>
          <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>Friend Requests</div>
          {st.incoming.map((r) => <RequestRow key={r.id} req={r} social={social} />)}
        </div>
      )}

      <BoardCard social={social} version={props.version} />

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <div style={{ display: "flex", flex: 1, minWidth: 0, alignItems: "center" }}>
          {st.friends.slice(0, 5).map((f, i) => <div key={f.id} style={{ marginLeft: i ? -10 : 0 }}><Avatar person={f} size={34} ring /></div>)}
          <span style={{ marginLeft: st.friends.length ? 10 : 0, fontSize: 14, fontWeight: 700, color: "#374151" }}>{st.friends.length ? st.friends.length + (st.friends.length === 1 ? " friend" : " friends") : st.loaded ? "No friends yet" : ""}</span>
        </div>
        <button onClick={() => setManage(true)} style={{ flexShrink: 0, background: "#1a73e8", color: "#fff", border: "none", borderRadius: 12, padding: "10px 14px", fontSize: 13.5, fontWeight: 700, minHeight: 42, display: "flex", alignItems: "center", gap: 6 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6" /></svg>
          Add Friends
        </button>
      </div>

      {!feed.loaded && feed.loading && <div style={{ textAlign: "center", padding: 30, color: "#9ca3af", fontSize: 14 }}>Loading feed...</div>}
      {feed.error && <div style={Object.assign({}, cardStyle, { textAlign: "center", color: "#dc2626", fontSize: 14 })}>Could not load the feed. <button onClick={() => social.loadFeed()} style={{ background: "none", border: "none", color: "#1a73e8", fontWeight: 700, fontSize: 14 }}>Retry</button></div>}
      {feed.loaded && feed.posts.length === 0 && (
        <div style={Object.assign({}, cardStyle, { padding: 26, textAlign: "center" })}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>Your Feed Is Quiet</div>
          <p style={{ fontSize: 14, color: "#6b7280", lineHeight: 1.5, margin: "8px 0 0" }}>{st.friends.length ? "When you or your friends post a workout or a run, it shows up here." : "Add friends by username, then post your workouts and runs to see each other's training here."}</p>
          <button onClick={social.invite} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, background: "#f0f5ff", color: "#1a73e8", border: "1px solid #dbe9fd", borderRadius: 12, padding: "12px", fontSize: 14.5, fontWeight: 700, minHeight: 48, marginTop: 16 }}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>
          Share Invite Link
        </button>
        </div>
      )}
      {feed.posts.map((p) => <PostCard key={p.id} post={p} social={social} onOpen={() => setOpen(p.id)} />)}
      {feed.more && (
        <button onClick={() => social.loadFeed(true)} disabled={feed.loading} style={{ width: "100%", background: "none", border: "none", color: "#1a73e8", fontSize: 14, fontWeight: 700, padding: "8px 0 4px", minHeight: 44 }}>{feed.loading ? "Loading..." : "Show Older Posts"}</button>
      )}
      {open && <PostSheet postId={open} social={social} onClose={() => setOpen(null)} />}
      {manage && <FriendsSheet social={social} onClose={() => setManage(false)} />}
    </div>
  );
}

function RequestRow(props) {
  const { req, social } = props;
  const [busy, setBusy] = useState(false);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0" }}>
      <PersonLink social={social} person={req.person} />
      <button disabled={busy} onClick={async () => { setBusy(true); await social.removeFriendship(req.id, true); setBusy(false); }} style={{ flexShrink: 0, background: "#fff", color: "#6b7280", border: "1px solid " + BORDER, borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 700, minHeight: 38 }}>Decline</button>
      <button disabled={busy} onClick={async () => { setBusy(true); await social.acceptRequest(req.id); setBusy(false); }} style={{ flexShrink: 0, background: "#1a73e8", color: "#fff", border: "none", borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 700, minHeight: 38 }}>Accept</button>
    </div>
  );
}

function runTiles(s) {
  const mi = s.units === "mi", km = (s.distanceM || 0) / 1000;
  const t = [{ v: (mi ? km / KM_PER_MI : km).toFixed(2), l: mi ? "Miles" : "Km" }, { v: formatClock(s.durationS || 0), l: "Time" }];
  if (km > 0) t.push({ v: formatPace(s.durationS / km, s.units).split(" ")[0], l: mi ? "Per Mile" : "Per Km" });
  return t;
}

export function PostCard(props) {
  const { post, social } = props;
  const s = post.summary || {};
  const a = post.author || {};
  const isRun = post.kind === "run";
  const dur = !isRun && s.durationSec ? fmtDur(s.durationSec) : "";
  const meta = [s.date ? prettyShort(s.date) : "", s.location || ""].filter(Boolean).join("  ·  ");
  const stats = isRun ? runTiles(s) : [{ v: s.sets || 0, l: "Sets" }];
  if (s.vol) stats.push({ v: fmtVolume(s.vol), l: "Volume" });
  if (s.pct != null && s.pct !== 0) stats.push({ v: (s.pct > 0 ? "+" : "") + s.pct + "%", l: "vs Last" });
  if (dur) stats.push({ v: dur, l: "Time" });
  const tiles = stats.slice(0, 4);
  const count = (post.comments || []).length;
  const lastC = count ? post.comments[count - 1] : null;
  return (
    <div style={Object.assign({}, cardStyle, { padding: 0 })}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px 0" }}>
        <button onClick={() => a.user_id && social.openProfile(a)} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", padding: 0, textAlign: "left", color: INK }}>
          <Avatar person={a} size={40} />
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14.5, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{post.mine ? "You" : "@" + (a.username || "lifter")}</span>
            <span style={{ display: "block", fontSize: 12, color: "#9ca3af", marginTop: 1 }}>{relTime(post.created_at)}</span>
          </span>
        </button>
        {!post.mine && a.user_id && <button onClick={() => social.openReport({ kind: "post", target: post.id, person: a })} aria-label="Report post" style={Object.assign({}, closeBtn, { minWidth: 40, color: "#9ca3af" })}><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg></button>}
        {post.mine && <button onClick={async () => { if (await social.deletePost(post) && props.onDeleted) props.onDeleted(); }} aria-label="Delete post" style={closeBtn}>✕</button>}
      </div>
      <div style={{ padding: "10px 16px 0" }}>
        <div style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.15 }}>{s.name || "Workout"}</div>
        {meta && <div style={{ fontSize: 12.5, color: "#6b7280", marginTop: 3 }}>{meta}</div>}
        {post.caption && <p style={{ fontSize: 14.5, color: "#1a2332", lineHeight: 1.45, margin: "10px 0 0", whiteSpace: "pre-wrap" }}>{post.caption}</p>}
      </div>
      {post.photoUrl && <img src={post.photoUrl} alt={"Photo from " + (post.mine ? "your" : "@" + a.username + "'s") + (isRun ? " run" : " workout")} loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} style={{ display: "block", width: "100%", aspectRatio: "4 / 5", objectFit: "cover", background: "#eef2f7", marginTop: 12 }} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(" + tiles.length + ",1fr)", gap: 8, padding: "12px 16px 0" }}>
        {tiles.map((x, i) => (
          <div key={i} style={{ background: "#f7f9fc", borderRadius: 12, padding: "9px 6px", textAlign: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: x.l === "vs Last" ? (String(x.v).charAt(0) === "+" ? "#16a34a" : "#dc2626") : "#1a2332" }}>{x.v}</div>
            <div style={{ fontSize: 10.5, color: "#9ca3af", fontWeight: 700, marginTop: 1 }}>{x.l}</div>
          </div>
        ))}
      </div>
      {(s.prs || []).length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "10px 16px 0" }}>
          {s.prs.map((p, i) => <span key={i} style={{ fontSize: 12, fontWeight: 700, color: "#b45309", background: "#fef3c7", borderRadius: 8, padding: "4px 8px" }}>PR {p.name}{p.weight ? " " + p.weight + "×" + p.reps : ""}</span>)}
        </div>
      )}
      {(s.topLifts || []).length > 0 && (
        <div style={{ padding: "8px 16px 0" }}>
          {s.topLifts.slice(0, 4).map((l, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13.5, padding: "6px 0", borderTop: i ? "1px solid #f3f4f6" : "none" }}>
              <span style={{ fontWeight: 600, color: "#374151", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.name}</span>
              <span style={{ fontWeight: 700, flexShrink: 0 }}>{l.weight ? l.weight + " × " + l.reps : l.sets + " sets"}</span>
            </div>
          ))}
        </div>
      )}
      {!post.mine && !isRun && post.workout_id && <div style={{ padding: "10px 16px 4px" }}><SaveWorkout post={post} social={social} /></div>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px 12px", marginTop: 6, borderTop: "1px solid #f3f4f6" }}>
        <button onClick={() => { if (props.onLike) props.onLike(); social.toggleLike(post); }} style={{ display: "flex", alignItems: "center", gap: 7, background: post.liked ? "#fff7ed" : "none", border: "none", borderRadius: 10, padding: "8px 10px", minHeight: 38, color: post.liked ? "#ea580c" : "#6b7280", fontSize: 13.5, fontWeight: 700 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill={post.liked ? "#f97316" : "none"} stroke={post.liked ? "#f97316" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></svg>
          {post.likeCount > 0 ? post.likeCount + " " : ""}Props
        </button>
        {props.onOpen && (
          <button onClick={props.onOpen} style={{ display: "flex", alignItems: "center", gap: 7, background: "none", border: "none", borderRadius: 10, padding: "8px 10px", minHeight: 38, color: MUTED, fontSize: 13.5, fontWeight: 700, flexShrink: 0 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z" /></svg>
            {count === 0 ? "Comment" : count === 1 ? "1 Comment" : count + " Comments"}
          </button>
        )}
        {post.likers && post.likers.length > 0 && <span style={{ fontSize: 12, color: "#9ca3af", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>from {post.likers.slice(0, 3).join(", ")}{post.likers.length > 3 ? " +" + (post.likers.length - 3) : ""}</span>}
      </div>
      {props.onOpen && lastC && (
        <button onClick={props.onOpen} style={{ display: "block", width: "100%", textAlign: "left", background: "#fafbfd", border: "none", borderTop: "1px solid #f3f4f6", padding: "11px 16px 12px", fontSize: 13.5, lineHeight: 1.4, color: "#374151", overflowWrap: "anywhere" }}>
          <strong style={{ color: INK }}>{lastC.mine ? "You" : "@" + lastC.author.username}</strong> {lastC.body}
        </button>
      )}
    </div>
  );
}

function SaveWorkout(props) {
  const [state, setState] = useState("idle"); // idle, busy, done
  return (
    <button disabled={state !== "idle"} onClick={async () => { setState("busy"); setState((await props.social.copyWorkout(props.post)) ? "done" : "idle"); }} style={{ width: "100%", background: state === "done" ? "#f0fdf4" : "#f0f5ff", color: state === "done" ? "#15803d" : ACCENT, border: "none", borderRadius: 12, minHeight: 44, fontSize: 14, fontWeight: 700 }}>{state === "busy" ? "Saving..." : state === "done" ? "Saved to Your Workouts" : "Save This Workout"}</button>
  );
}

/** Avatar and name that open the person's profile. */
function PersonLink(props) {
  return (
    <button onClick={() => props.social.openProfile(props.person)} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", padding: 0, minHeight: 44, textAlign: "left", color: INK }}>
      <Avatar person={props.person} size={38} />
      <span style={{ minWidth: 0, fontSize: 14.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>@{props.person.username}</span>
    </button>
  );
}

export function FriendsSheet(props) {
  const social = props.social;
  const st = social.state;
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    const h = cleanUsername(q);
    if (h.length < 2) { setResults([]); return; }
    let live = true;
    setSearching(true);
    const t = setTimeout(async () => {
      const r = await social.searchUsers(h);
      if (live) { setResults(r); setSearching(false); }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  function relation(uid) {
    if (st.friends.some((f) => f.user_id === uid)) return "friend";
    if (st.outgoing.some((f) => f.person.user_id === uid)) return "sent";
    if (st.incoming.some((f) => f.person.user_id === uid)) return "incoming";
    return "none";
  }
  async function add(username, uid) { setBusyId(uid); await social.sendFriendRequest(username); setBusyId(null); }

  const smallBtn = { flexShrink: 0, borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 700, minHeight: 38 };
  return (
    <div style={overlay}>
      <div style={sheet}>
        <div style={sheetHead}>
          <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>Friends</h2>
          <button onClick={props.onClose} style={xBtn}>✕</button>
        </div>
        <div style={{ position: "relative", marginBottom: 12 }}>
          <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", fontSize: 16, fontWeight: 600, color: "#9ca3af" }}>@</span>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by username" autoCapitalize="none" autoCorrect="off" style={Object.assign({}, fieldStyle, { paddingLeft: 30 })} />
        </div>
        <button onClick={social.invite} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, background: "#f0f5ff", color: "#1a73e8", border: "1px solid #dbe9fd", borderRadius: 12, padding: "12px", fontSize: 14.5, fontWeight: 700, minHeight: 48, marginBottom: 14, flexShrink: 0 }}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>
          Share Invite Link
        </button>
        <div style={{ flex: 1, overflowY: "auto" }}>
          {cleanUsername(q).length >= 2 && (
            <div style={{ marginBottom: 16 }}>
              {searching && <div style={{ fontSize: 13, color: "#9ca3af", padding: "6px 2px" }}>Searching...</div>}
              {!searching && results.length === 0 && <div style={{ fontSize: 13, color: "#9ca3af", padding: "6px 2px" }}>No one found with that username.</div>}
              {results.map((u) => {
                const rel = relation(u.user_id);
                return (
                  <div key={u.user_id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid #f3f4f6" }}>
                    <PersonLink social={social} person={u} />
                    {rel === "friend" && <span style={{ fontSize: 12.5, fontWeight: 700, color: "#16a34a" }}>Friends</span>}
                    {rel === "sent" && <span style={{ fontSize: 12.5, fontWeight: 700, color: "#9ca3af" }}>Requested</span>}
                    {rel === "incoming" && <button onClick={() => { const r = st.incoming.find((x) => x.person.user_id === u.user_id); if (r) social.acceptRequest(r.id); }} style={Object.assign({}, smallBtn, { background: "#1a73e8", color: "#fff", border: "none" })}>Accept</button>}
                    {rel === "none" && <button disabled={busyId === u.user_id} onClick={() => add(u.username, u.user_id)} style={Object.assign({}, smallBtn, { background: "#1a73e8", color: "#fff", border: "none" })}>{busyId === u.user_id ? "..." : "Add"}</button>}
                  </div>
                );
              })}
            </div>
          )}

          {st.incoming.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <div style={labelStyle}>Requests</div>
              {st.incoming.map((r) => <RequestRow key={r.id} req={r} social={social} />)}
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <div style={labelStyle}>Your Friends ({st.friends.length})</div>
            {st.friends.length === 0 && <p style={{ fontSize: 13.5, color: "#9ca3af", margin: 0 }}>Search a username above, or share your invite link. Your username is @{st.me ? st.me.username : "..."}.</p>}
            {st.friends.map((f) => (
              <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid #f3f4f6" }}>
                <PersonLink social={social} person={f} />
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#c7ccd4" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M9 18l6-6-6-6" /></svg>
              </div>
            ))}
          </div>

          {st.outgoing.length > 0 && (
            <div>
              <div style={labelStyle}>Sent</div>
              {st.outgoing.map((r) => (
                <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid #f3f4f6" }}>
                  <PersonLink social={social} person={r.person} />
                  <button onClick={() => social.removeFriendship(r.id, true)} style={Object.assign({}, smallBtn, { background: "#fff", color: "#6b7280", border: "1px solid " + BORDER })}>Cancel</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


// ─── One post with its comments ───
export function PostSheet(props) {
  const { postId, social } = props;
  const [post, setPost] = useState(() => social.feed.posts.find((p) => p.id === postId) || null);
  const [state, setState] = useState(post ? "ok" : "loading"); // loading, ok, gone, error
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  async function load() {
    try { const p = await social.loadPost(postId); setPost(p); setState(p ? "ok" : "gone"); }
    catch (e) { setState((s) => (s === "ok" ? "ok" : "error")); }
  }
  useEffect(() => { load(); }, [postId]);

  function onLike() {
    setPost((p) => Object.assign({}, p, { liked: !p.liked, likeCount: p.likeCount + (p.liked ? -1 : 1), likers: p.liked ? p.likers.filter((x) => x !== "you") : ["you"].concat(p.likers) }));
  }
  async function send() {
    if (!text.trim() || busy) return;
    setBusy(true);
    const c = await social.addComment(post, text);
    setBusy(false);
    if (!c) return;
    setText("");
    setPost((p) => Object.assign({}, p, { comments: p.comments.concat([c]) }));
    setTimeout(() => { if (endRef.current) endRef.current.scrollIntoView({ behavior: "smooth", block: "end" }); }, 60);
  }
  async function remove(c) {
    if (await social.deleteComment(post, c)) setPost((p) => Object.assign({}, p, { comments: p.comments.filter((x) => x.id !== c.id) }));
  }

  const footer = state === "ok" && post ? (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
      <input value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} onKeyDown={(e) => { if (e.key === "Enter") send(); }} placeholder="Add a comment" enterKeyHint="send" aria-label="Add a comment" style={Object.assign({}, fieldStyle, { minHeight: 48, padding: "12px 14px", flex: 1, minWidth: 0 })} />
      <button onClick={send} disabled={busy || !text.trim()} style={{ background: busy || !text.trim() ? "#c7d6f0" : ACCENT, color: "#fff", border: "none", borderRadius: 12, padding: "0 18px", minHeight: 48, fontSize: 15, fontWeight: 700, flexShrink: 0 }}>{busy ? "..." : "Send"}</button>
    </div>
  ) : null;

  return (
    <Sheet title="Post" onClose={props.onClose} footer={footer}>
      {state === "loading" && <div style={{ padding: 40 }}><Spinner /></div>}
      {state === "gone" && <p style={{ fontSize: 14.5, color: MUTED, textAlign: "center", padding: "24px 12px", margin: 0, textWrap: "balance" }}>This post isn't available anymore.</p>}
      {state === "error" && <div style={{ textAlign: "center", padding: "20px 0" }}><p style={{ fontSize: 14.5, color: MUTED, margin: "0 0 14px" }}>Couldn't load this post.</p><button onClick={() => { setState("loading"); load(); }} style={ghostBtn}>Try Again</button></div>}
      {state === "ok" && post && (
        <div>
          <PostCard post={post} social={social} onLike={onLike} onDeleted={props.onClose} />
          <div style={Object.assign({}, labelStyle, { margin: "16px 0 6px" })}>Comments</div>
          {post.comments.length === 0 && <p style={{ fontSize: 14, color: FAINT, margin: "4px 0 8px" }}>No comments yet. Say something nice.</p>}
          {post.comments.map((c) => (
            <div key={c.id} style={{ display: "flex", gap: 10, padding: "9px 0" }}>
              <button onClick={() => c.author.user_id && social.openProfile(c.author)} aria-label={"Open @" + c.author.username} style={{ background: "none", border: "none", padding: 0, alignSelf: "flex-start" }}><Avatar person={c.author} size={34} /></button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: FAINT }}><strong style={{ color: INK, fontSize: 14 }}>{c.mine ? "You" : "@" + c.author.username}</strong>  {relTime(c.created_at)}{!c.mine && c.author.user_id && <button onClick={() => social.openReport({ kind: "comment", target: c.id, person: c.author })} style={{ background: "none", border: "none", color: FAINT, fontSize: 13, fontWeight: 600, padding: "6px 10px", margin: "-6px 0" }}>Report</button>}</div>
                <div style={{ fontSize: 14.5, lineHeight: 1.45, marginTop: 2, overflowWrap: "anywhere" }}>{c.body}</div>
              </div>
              {(c.mine || post.mine) && <button onClick={() => remove(c)} aria-label="Delete comment" style={Object.assign({}, closeBtn, { fontSize: 15, minWidth: 40, justifyContent: "center" })}>✕</button>}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}
    </Sheet>
  );
}

// ─── Notifications ───
const PREFS = [
  ["friend_workouts", "Friends' Workouts", "When a friend posts a finished workout"],
  ["friend_runs", "Friends' Runs", "When a friend posts a run"],
  ["comments", "Comments", "On your posts and ones you've commented on"],
  ["likes", "Props", "When someone gives you Props"],
  ["friend_requests", "Friend Requests", "New requests and accepted ones"],
];

export function NotificationSettings(props) {
  const { social, autoPost, onAutoPost } = props;
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); social.loadPrefs().catch(() => setFailed(true)); };
  useEffect(load, []);
  const [phone, setPhone] = useState(null); // whether iPhone alerts are allowed
  useEffect(() => {
    const check = () => alertStatus().then(setPhone);
    check();
    document.addEventListener("visibilitychange", check); // back from iPhone Settings
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  const off = phone === "denied" || phone === "prompt";
  return (
    <div>
      {phone && (
        <div style={{ background: off ? "#fffbeb" : "#f0f5ff", borderRadius: 14, padding: "13px 14px", marginBottom: 6 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{phone === "granted" ? "Lock Screen Alerts Are On" : off ? "Lock Screen Alerts Are Off" : "Lock Screen Alerts"}</div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 2, lineHeight: 1.4 }}>{phone === "granted" ? "For friends' activity and your rest timer." : phone === "denied" ? "In iPhone Settings, open Apps, ForwardFit, Notifications." : phone === "none" ? "These come with the iPhone app." : "For friends' activity and your rest timer."}</div>
          {phone === "prompt" && <button onClick={() => askForAlerts().then(setPhone)} style={{ marginTop: 10, width: "100%", background: ACCENT, color: "#fff", border: "none", borderRadius: 12, minHeight: 46, fontSize: 14.5, fontWeight: 700 }}>Turn On Alerts</button>}
        </div>
      )}
      {failed && <div style={{ textAlign: "center" }}><p style={{ fontSize: 14, color: MUTED }}>Couldn't load your settings.</p><button onClick={load} style={ghostBtn}>Try Again</button></div>}
      {!failed && !social.prefs && <div style={{ padding: 30 }}><Spinner /></div>}
      {social.prefs && PREFS.map(([k, label, sub]) => <Toggle key={k} label={label} sub={sub} on={social.prefs[k]} onChange={(v) => social.savePref(k, v)} />)}
      <div style={Object.assign({}, labelStyle, { margin: "20px 0 0" })}>What Friends See</div>
      {social.prefs && <Toggle label="My Stats" sub="Totals, best lifts and training calendar" on={social.prefs.share_stats} onChange={(v) => social.savePref("share_stats", v)} />}
      {social.prefs && <Toggle label="Leaderboards" sub="Show me in friends' weekly rankings" on={social.prefs.on_leaderboards} onChange={(v) => social.savePref("on_leaderboards", v)} />}
      <Toggle label="Post Automatically" sub="Share every workout and run you finish" on={!!autoPost} onChange={onAutoPost} />
      <Blocked social={social} />
    </div>
  );
}

function Blocked(props) {
  const [list, setList] = useState([]);
  const load = () => loadBlocks().then((r) => setList(r || [])).catch((e) => console.warn("blocks", e));
  useEffect(() => { load(); }, []);
  if (!list.length) return null;
  return (
    <div>
      <div style={Object.assign({}, labelStyle, { margin: "20px 0 4px" })}>Blocked</div>
      {list.map((p) => (
        <div key={p.user_id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0" }}>
          <Avatar person={p} size={38} />
          <span style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>@{p.username}</span>
          <button onClick={() => unblockPerson(p.user_id).then(load).catch(() => appConfirm({ title: "Couldn't Unblock", message: "Check your connection and try again.", confirmLabel: "OK" }))} style={{ background: "#fff", color: MUTED, border: "1px solid " + BORDER, borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 700, minHeight: 40 }}>Unblock</button>
        </div>
      ))}
    </div>
  );
}

const NOTE_COLOR = { post: "#1a73e8", like: "#f97316", comment: "#7c3aed", friend_request: "#16a34a", friend_accept: "#16a34a" };

export function NotificationsSheet(props) {
  const { social } = props;
  const [view, setView] = useState("list");
  const [unread] = useState(() => new Set(social.notes.list.filter((n) => !n.read_at).map((n) => n.id))); // still highlighted after they're marked read
  useEffect(() => { social.loadNotes(); }, []);
  useEffect(() => { social.markNotesRead(); }, [social.notes.list.length]);
  const { list, loaded, error } = social.notes;
  if (view === "settings") return <Sheet title="Notification Settings" onClose={props.onClose} footer={<button onClick={() => setView("list")} style={ghostBtn}>Back to Notifications</button>}><NotificationSettings social={social} autoPost={props.autoPost} onAutoPost={props.onAutoPost} /></Sheet>;
  return (
    <Sheet title="Notifications" onClose={props.onClose} footer={<button onClick={() => setView("settings")} style={ghostBtn}>Choose What You Get</button>}>
      {social.state.incoming.length > 0 && <div style={{ background: "#f0f5ff", borderRadius: 14, padding: "8px 14px", marginBottom: 10 }}>{social.state.incoming.map((r) => <RequestRow key={r.id} req={r} social={social} />)}</div>}
      {!loaded && <div style={{ padding: 40 }}><Spinner /></div>}
      {loaded && error && !list.length && <div style={{ textAlign: "center", padding: "16px 0" }}><p style={{ fontSize: 14.5, color: MUTED }}>Couldn't load your notifications.</p><button onClick={social.loadNotes} style={ghostBtn}>Try Again</button></div>}
      {loaded && !error && !list.length && <div style={{ textAlign: "center", padding: "28px 16px" }}><div style={{ fontSize: 17, fontWeight: 800 }}>All Caught Up</div><p style={{ fontSize: 14, color: MUTED, lineHeight: 1.5, margin: "8px 0 0", textWrap: "balance" }}>When a friend finishes a workout, comments or gives you Props, you'll see it here.</p></div>}
      {list.map((n) => (
        <button key={n.id} onClick={() => props.onOpen(n)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", background: unread.has(n.id) ? "#f5f9ff" : "none", border: "none", borderRadius: 12, padding: "10px 8px", minHeight: 58, color: INK }}>
          <span style={{ position: "relative", flexShrink: 0 }}><Avatar person={n.actor} size={40} /><span style={{ position: "absolute", right: -2, bottom: -2, width: 14, height: 14, borderRadius: "50%", background: NOTE_COLOR[n.kind], border: "2px solid #fff" }} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14.5, fontWeight: unread.has(n.id) ? 700 : 500, lineHeight: 1.35, overflowWrap: "anywhere" }}>{noteText(n)}</span>
            <span style={{ display: "block", fontSize: 12.5, color: FAINT, marginTop: 2 }}>{relTime(n.created_at)}</span>
          </span>
        </button>
      ))}
    </Sheet>
  );
}
