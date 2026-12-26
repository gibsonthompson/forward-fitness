// Vercel serverless function: POST /api/push  { id }
// The database calls this when it creates a notification (iron_push_send). It can only send that one
// notification, once, to its owner's phones, so a call from anyone else does nothing.
import { apnsReady, sendAlerts } from "../server/apns.js";
import { noteText } from "../src/lib/noteText.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function rpc(name, args) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const r = await fetch(url + "/rest/v1/rpc/" + name, {
    method: "POST", headers: { "content-type": "application/json", apikey: anon, Authorization: "Bearer " + anon },
    body: JSON.stringify(args), signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(name + " " + r.status);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") { res.status(405).json({ error: "Method not allowed" }); return; }
  let body = {};
  try { body = (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body) || {}; } catch (e) { /* not JSON */ }
  if (!UUID.test(String(body.id || ""))) { res.status(400).json({ error: "Bad request" }); return; }
  // Before claiming, so nothing is marked as sent that couldn't be.
  if (!apnsReady()) { console.error("push: APNS_KEY or APNS_KEY_ID is missing"); res.status(503).json({ error: "Alerts aren't set up yet." }); return; }
  try {
    const n = await rpc("iron_push_claim", { p_id: body.id });
    if (!n || !n.tokens.length) { res.status(200).json({ ok: true }); return; }
    const text = noteText({ kind: n.kind, actor: { username: n.actor }, post: n.post_id ? { kind: n.post_kind, name: n.post_name } : null });
    const out = await sendAlerts(n.tokens, {
      aps: { alert: { title: "ForwardFit", body: text }, sound: "default", "thread-id": n.kind === "post" ? "friends" : "social" },
      post_id: n.post_id || undefined,
    });
    for (const r of out) {
      if (r.status === 200) continue;
      console.error("push", r.status, r.reason); // never the token
      if (r.status === 410 || r.reason === "BadDeviceToken") await rpc("iron_push_forget", { p_token: r.token }).catch(() => {});
    }
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error("push", String((e && e.message) || e).slice(0, 200));
    res.status(502).json({ error: "Couldn't send" });
  }
}
