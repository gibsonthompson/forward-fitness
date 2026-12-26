// Friends, the feed, comments and notifications. The database rules decide who can see what:
// supabase/migrations/20261224_iron_friends_rules.sql and 20261225_iron_food_and_social.sql.
import { useState, useEffect, useRef } from "react";
import { supabase } from "../supabaseClient";
import { appConfirm } from "../ui/confirm";
import { cleanUsername } from "../lib/username";
import { noteText } from "../lib/noteText";
import { inviteUrl } from "../lib/invite";
import { askForAlerts, connectAlerts } from "./alerts";
import { photoLinks, removePostPhoto, uploadPostPhoto } from "./postPhotos";
import { shareLink } from "./shareLink";

const PREF_KEYS = ["friend_workouts", "friend_runs", "likes", "comments", "friend_requests", "share_stats", "on_leaderboards"];
const DEFAULT_PREFS = { friend_workouts: true, friend_runs: true, likes: true, comments: true, friend_requests: true, share_stats: true, on_leaderboards: true };

export function useSocial({ userId: USER_ID, login, flash, profile, updateProfile, ready, onOpenPost }) {
  const [socialState, setSocialState] = useState({ me: null, friends: [], incoming: [], outgoing: [], loaded: false });
  const [feed, setFeed] = useState({ posts: [], loaded: false, loading: false, error: false });
  const socialRef = useRef(socialState);
  useEffect(() => { socialRef.current = socialState; }, [socialState]);

  async function fetchPeople(ids) {
    const uniq = Array.from(new Set(ids.filter(Boolean)));
    if (!uniq.length) return {};
    const r = await supabase.from("iron_public_profiles").select("user_id,username,avatar").in("user_id", uniq);
    const map = {};
    (r.data || []).forEach((p) => { map[p.user_id] = p; });
    return map;
  }

  async function ensurePublicProfile(p) {
    try {
      const cur = await supabase.from("iron_public_profiles").select("user_id,username,avatar").eq("user_id", USER_ID).maybeSingle();
      if (cur.error) throw cur.error;
      if (cur.data) {
        if ((p.avatar || "") !== (cur.data.avatar || "")) await supabase.from("iron_public_profiles").update({ avatar: p.avatar || null, updated_at: new Date().toISOString() }).eq("user_id", USER_ID);
        return;
      }
      const u = await supabase.auth.getUser();
      const email = u && u.data && u.data.user ? u.data.user.email || "" : "";
      const login = cleanUsername(email.split("@")[0]);
      const wanted = cleanUsername(p.username) || login || ("lifter" + String(USER_ID).replace(/-/g, "").slice(0, 6));
      let ins = await supabase.from("iron_public_profiles").insert({ user_id: USER_ID, username: wanted, avatar: p.avatar || null });
      if (ins.error && login && wanted !== login) ins = await supabase.from("iron_public_profiles").insert({ user_id: USER_ID, username: login, avatar: p.avatar || null });
      if (ins.error) await supabase.from("iron_public_profiles").insert({ user_id: USER_ID, username: wanted + String(USER_ID).replace(/-/g, "").slice(0, 4), avatar: p.avatar || null });
    } catch (e) { console.warn("public profile", e); }
  }

  async function loadSocial() {
    try {
      const fr = await supabase.from("iron_friendships").select("id,requester,addressee,status,created_at,accepted_at");
      if (fr.error) throw fr.error;
      const rows = fr.data || [];
      const other = (r) => (r.requester === USER_ID ? r.addressee : r.requester);
      const people = await fetchPeople(rows.map(other).concat([USER_ID]));
      const person = (id) => people[id] || { user_id: id, username: "lifter", avatar: "" };
      setSocialState({
        me: people[USER_ID] || null,
        friends: rows.filter((r) => r.status === "accepted").map((r) => Object.assign({ id: r.id, since: r.accepted_at }, person(other(r)))).sort((a, b) => a.username.localeCompare(b.username)),
        incoming: rows.filter((r) => r.status === "pending" && r.addressee === USER_ID).map((r) => ({ id: r.id, person: person(r.requester) })),
        outgoing: rows.filter((r) => r.status === "pending" && r.requester === USER_ID).map((r) => ({ id: r.id, person: person(r.addressee) })),
        loaded: true,
      });
    } catch (e) { console.warn("social", e); }
  }

  async function searchUsers(h) {
    const pat = h.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
    const r = await supabase.from("iron_public_profiles").select("user_id,username,avatar").ilike("username", pat).neq("user_id", USER_ID).order("username").limit(8);
    return r.error ? [] : (r.data || []);
  }

  async function sendFriendRequest(username) {
    const h = cleanUsername(username);
    if (!h) return false;
    const found = await supabase.from("iron_public_profiles").select("user_id,username").eq("username", h).maybeSingle();
    if (found.error || !found.data) { flash("No one found with that username", "err"); return false; }
    if (found.data.user_id === USER_ID) { flash("That's you", "err"); return false; }
    const theirs = socialRef.current.incoming.find((r) => r.person.user_id === found.data.user_id);
    if (theirs) return acceptRequest(theirs.id);
    const ins = await supabase.from("iron_friendships").insert({ requester: USER_ID, addressee: found.data.user_id });
    if (ins.error) { flash(ins.error.code === "23505" ? "You're already connected, or a request is pending" : "Could not send request", "err"); return false; }
    flash("Request sent to @" + found.data.username);
    askForAlerts(); // so they hear when it's accepted
    await loadSocial();
    return true;
  }

  /** Share your own invite link. */
  async function invite() {
    const name = (socialRef.current.me && socialRef.current.me.username) || profile.username;
    if (!name) { flash("Add a username first, then invite friends", "err"); return; }
    try {
      const out = await shareLink({ title: "ForwardFit", text: "Train with me on ForwardFit. I'm @" + name + ".", url: inviteUrl(name) });
      if (out === "copied") flash("Invite link copied");
    } catch (e) { flash("Couldn't share the link. Friends can add you with @" + name, "err"); }
  }

  /** They opened someone's invite link before signing in. */
  async function offerInvite(from) {
    const s = socialRef.current;
    const known = s.friends.concat(s.outgoing.map((r) => r.person), s.me ? [s.me] : []);
    if (known.some((p) => p.username === from)) return;
    const yes = await appConfirm({ title: "Add @" + from + "?", message: "They invited you. Once you're friends, you'll see each other's posts, records and leaderboard.", confirmLabel: "Add Friend" });
    if (yes) await sendFriendRequest(from);
  }

  async function acceptRequest(id) {
    const r = await supabase.from("iron_friendships").update({ status: "accepted", accepted_at: new Date().toISOString() }).eq("id", id);
    if (r.error) { flash("Could not accept", "err"); return false; }
    flash("You're now friends");
    askForAlerts();
    await loadSocial();
    loadFeed();
    return true;
  }

  async function removeFriendship(id, quiet) {
    const r = await supabase.from("iron_friendships").delete().eq("id", id);
    if (r.error) { flash("Could not update", "err"); return false; }
    if (!quiet) flash("Friend removed");
    await loadSocial();
    loadFeed();
    return true;
  }

  // Adds the author, Props and comments to raw post rows.
  async function fillPosts(rows) {
    if (!rows.length) return [];
    const ids = rows.map((p) => p.id);
    const [l, c] = await Promise.all([
      supabase.from("iron_post_likes").select("post_id,user_id").in("post_id", ids),
      supabase.from("iron_post_comments").select("id,post_id,user_id,body,created_at").in("post_id", ids).order("created_at", { ascending: true }).limit(1000),
    ]);
    const likes = l.error ? [] : l.data || [];
    const comments = c.error ? [] : c.data || [];
    const [people, photos] = await Promise.all([fetchPeople(rows.concat(likes, comments).map((x) => x.user_id)), photoLinks(rows.map((p) => p.photo).filter(Boolean)).catch(() => ({}))]);
    const name = (id) => (id === USER_ID ? "you" : people[id] ? "@" + people[id].username : "a friend");
    return rows.map((p) => {
      const pl = likes.filter((x) => x.post_id === p.id);
      return Object.assign({}, p, {
        author: people[p.user_id] || { username: "lifter" }, mine: p.user_id === USER_ID, photoUrl: p.photo ? photos[p.photo] || null : null,
        likeCount: pl.length, liked: pl.some((x) => x.user_id === USER_ID), likers: pl.map((x) => name(x.user_id)),
        comments: comments.filter((x) => x.post_id === p.id).map((x) => Object.assign({}, x, { author: people[x.user_id] || { username: "lifter" }, mine: x.user_id === USER_ID })),
      });
    });
  }

  const POST_COLS = "id,user_id,workout_id,run_id,kind,summary,caption,photo,created_at";
  const PAGE = 20;
  const feedSize = useRef(PAGE);
  const feedCall = useRef(0);

  /** more: also load the next page of older posts. */
  async function loadFeed(more) {
    if (more === true) feedSize.current += PAGE;
    const call = ++feedCall.current;
    setFeed((f) => Object.assign({}, f, { loading: true, error: false }));
    try {
      const r = await supabase.from("iron_posts").select(POST_COLS).order("created_at", { ascending: false }).limit(feedSize.current);
      if (r.error) throw r.error;
      const posts = await fillPosts(r.data || []);
      if (call === feedCall.current) setFeed({ loaded: true, loading: false, error: false, posts, more: posts.length >= feedSize.current });
    } catch (e) {
      console.warn("feed", e);
      if (call === feedCall.current) setFeed((f) => Object.assign({}, f, { loading: false, loaded: true, error: true }));
    }
  }

  /** One person's newest posts. */
  async function loadPostsBy(userId, n) {
    const r = await supabase.from("iron_posts").select(POST_COLS).eq("user_id", userId).order("created_at", { ascending: false }).limit(n);
    if (r.error) throw r.error;
    return fillPosts(r.data || []);
  }

  /** One post for the post screen. null when it was deleted or you're no longer friends. */
  async function loadPost(id) {
    const r = await supabase.from("iron_posts").select(POST_COLS).eq("id", id).maybeSingle();
    if (r.error) throw r.error;
    return r.data ? (await fillPosts([r.data]))[0] : null;
  }

  // Keep the feed's copy of a post in step with changes made anywhere.
  function patchPost(id, fn) {
    setFeed((f) => Object.assign({}, f, { posts: f.posts.map((p) => (p.id === id ? fn(p) : p)) }));
  }

  /** kind is "workout" or "run". refId is the saved workout or run. photoBlob is optional. */
  async function createPost(summary, caption, refId, kind, photoBlob) {
    const isRun = kind === "run";
    let photo = null;
    if (photoBlob) {
      try { photo = await uploadPostPhoto(USER_ID, photoBlob); }
      catch (e) { console.warn("photo", e); flash("Your photo didn't upload. Check your connection and try again.", "err"); return false; }
    }
    const r = await supabase.from("iron_posts").insert({ user_id: USER_ID, kind: isRun ? "run" : "workout", workout_id: isRun ? null : refId || null, run_id: isRun ? refId || null : null, summary, caption: (caption || "").trim() || null, photo });
    if (r.error) {
      if (photo) removePostPhoto(photo); flash("Could not post: " + r.error.message, "err"); return false; }
    flash(socialRef.current.friends.length ? "Posted to your friends" : "Posted. Add friends so they can see it.");
    loadFeed();
    return true;
  }

  async function addComment(post, text) {
    const r = await supabase.from("iron_post_comments").insert({ post_id: post.id, body: text.trim().slice(0, 500) }).select("id,post_id,user_id,body,created_at").single();
    if (r.error) { flash("Could not send your comment", "err"); return null; }
    const c = Object.assign({}, r.data, { author: socialRef.current.me || { username: "you" }, mine: true });
    patchPost(post.id, (p) => Object.assign({}, p, { comments: p.comments.concat([c]) }));
    return c;
  }

  async function deleteComment(post, c) {
    const yes = await appConfirm({ title: "Delete Comment?", message: c.mine ? "This removes your comment." : "This removes @" + c.author.username + "'s comment from your post.", confirmLabel: "Delete", danger: true });
    if (!yes) return false;
    const r = await supabase.from("iron_post_comments").delete().eq("id", c.id);
    if (r.error) { flash("Could not delete", "err"); return false; }
    patchPost(post.id, (p) => Object.assign({}, p, { comments: p.comments.filter((x) => x.id !== c.id) }));
    return true;
  }

  async function toggleLike(post) {
    const liked = !post.liked;
    setFeed((f) => Object.assign({}, f, { posts: f.posts.map((p) => (p.id === post.id ? Object.assign({}, p, { liked, likeCount: p.likeCount + (liked ? 1 : -1), likers: liked ? ["you"].concat(p.likers.filter((x) => x !== "you")) : p.likers.filter((x) => x !== "you") }) : p)) }));
    const r = liked
      ? await supabase.from("iron_post_likes").insert({ post_id: post.id, user_id: USER_ID })
      : await supabase.from("iron_post_likes").delete().eq("post_id", post.id).eq("user_id", USER_ID);
    if (r.error && r.error.code !== "23505") { loadFeed(); return false; }
    return true;
  }

  async function deletePost(post) {
    const yes = await appConfirm({ title: "Delete post?", message: "This removes it from your friends' feeds. It stays in your own log.", confirmLabel: "Delete", danger: true });
    if (!yes) return false;
    const r = await supabase.from("iron_posts").delete().eq("id", post.id);
    if (r.error) { flash("Could not delete", "err"); return false; }
    if (post.photo) removePostPhoto(post.photo);
    setFeed((f) => Object.assign({}, f, { posts: f.posts.filter((p) => p.id !== post.id) }));
    return true;
  }

  async function setHandle(name) {
    const h = cleanUsername(name);
    if (h.length < 3) { flash("Usernames need at least 3 letters or numbers", "err"); return false; }
    const r = await supabase.from("iron_public_profiles").upsert({ user_id: USER_ID, username: h, avatar: profile.avatar || null, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (r.error) { flash(r.error.code === "23505" ? "@" + h + " is taken" : "Could not save username", "err"); return false; }
    const ok = await updateProfile({ username: h }, login && login !== h ? "Username saved. You still sign in with @" + login : "Username saved");
    await loadSocial();
    return ok;
  }

  // ─── Notifications ───
  const [notes, setNotes] = useState({ list: [], loaded: false, error: false });
  const [prefs, setPrefs] = useState(null);
  const seen = useRef(null); // ids already loaded, so only new ones show a message

  async function loadNotes() {
    try {
      const r = await supabase.from("iron_notifications").select("id,actor_id,kind,post_id,created_at,read_at,post:iron_posts(kind,name:summary->>name)").order("created_at", { ascending: false }).limit(50);
      if (r.error) throw r.error;
      const people = await fetchPeople((r.data || []).map((n) => n.actor_id));
      const list = (r.data || []).map((n) => Object.assign({}, n, { actor: people[n.actor_id] || { username: "someone" } }));
      const fresh = seen.current ? list.filter((n) => !n.read_at && !seen.current.has(n.id)) : [];
      seen.current = new Set(list.map((n) => n.id));
      setNotes({ list, loaded: true, error: false });
      if (fresh.length) {
        flash(fresh.length === 1 ? noteText(fresh[0]) : fresh.length + " new notifications");
        if (fresh.some((n) => n.kind === "friend_request" || n.kind === "friend_accept")) loadSocial();
        if (fresh.some((n) => n.post_id)) loadFeed();
      }
    } catch (e) {
      console.warn("notifications", e);
      setNotes((n) => Object.assign({}, n, { loaded: true, error: true }));
    }
  }

  async function markNotesRead() {
    const now = new Date().toISOString();
    if (!notes.list.some((n) => !n.read_at)) return;
    setNotes((s) => Object.assign({}, s, { list: s.list.map((n) => (n.read_at ? n : Object.assign({}, n, { read_at: now }))) }));
    await supabase.from("iron_notifications").update({ read_at: now }).is("read_at", null);
  }

  async function loadPrefs() {
    const r = await supabase.from("iron_notification_prefs").select(PREF_KEYS.join(",")).maybeSingle();
    if (r.error) throw r.error;
    setPrefs(Object.assign({}, DEFAULT_PREFS, r.data || {}));
  }
  async function savePref(key, on) {
    const before = prefs;
    const next = Object.assign({}, prefs, { [key]: on });
    setPrefs(next);
    const r = await supabase.from("iron_notification_prefs").upsert(Object.assign({ user_id: USER_ID }, next), { onConflict: "user_id" });
    if (r.error) { setPrefs(before); flash("Could not save that setting", "err"); }
  }

  // Check when the app opens, when it comes back to the front, and once a minute while it's open.
  useEffect(() => {
    if (!ready) return;
    const check = () => { if (document.visibilityState === "visible") loadNotes(); };
    check();
    const id = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", check); };
  }, [ready, USER_ID]);

  const openRef = useRef(onOpenPost); openRef.current = onOpenPost;
  const notesRef = useRef(loadNotes); notesRef.current = loadNotes;
  useEffect(() => (ready ? connectAlerts({ onOpen: (id) => openRef.current(id), onArrive: () => notesRef.current() }) : undefined), [ready, USER_ID]);

  return {
    state: socialState, feed, notes, prefs, unread: notes.list.filter((n) => !n.read_at).length,
    ensurePublicProfile, loadSocial, loadFeed, loadPost, loadPostsBy, searchUsers, invite, offerInvite, sendFriendRequest, acceptRequest, removeFriendship,
    createPost, toggleLike, deletePost, addComment, deleteComment, setHandle, loadNotes, markNotesRead, loadPrefs, savePref,
  };
}
