// Deletes the signed-in person's account: photos, then every row, then the login. Whose account it is
// comes only from their sign-in, never from the request. Each step can be repeated, and the login goes
// last, so if anything fails they can simply try again.
//
// POST { confirm: "delete" } -> 200 { ok: true, login: boolean } | 400 | 401 | 500
// login is false when another app in this Supabase project uses the same login, which is then kept.
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://forwardfitness.app", "https://www.forwardfitness.app", "capacitor://localhost"];
const BUCKET = "iron-post-photos";

function cors(origin: string | null) {
  const ok = origin && (ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : "https://forwardfitness.app",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Vary": "Origin",
  };
}

Deno.serve(async (req) => {
  const headers = cors(req.headers.get("origin"));
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data, error: who } = await admin.auth.getUser(token);
  if (who || !data?.user) return json({ error: "Please sign in again." }, 401);
  const id = data.user.id;

  let body: { confirm?: unknown } = {};
  try { body = await req.json(); } catch { /* checked below */ }
  if (body.confirm !== "delete") return json({ error: "Not confirmed." }, 400);

  let step = "photos";
  try {
    for (let i = 0; i < 200; i++) {
      const { data: files, error } = await admin.storage.from(BUCKET).list(id, { limit: 100 });
      if (error) throw error;
      if (!files.length) break;
      const { error: e2 } = await admin.storage.from(BUCKET).remove(files.map((f) => id + "/" + f.name));
      if (e2) throw e2;
    }
    step = "data";
    const { data: ours, error: e3 } = await admin.rpc("iron_delete_account", { p_user: id });
    if (e3) throw e3;
    if (ours === true) {
      step = "login";
      const { error: e4 } = await admin.auth.admin.deleteUser(id);
      if (e4) throw e4;
    }
    return json({ ok: true, login: ours === true });
  } catch (e) {
    console.error("delete-account", step, String((e as Error)?.message || e).slice(0, 200));
    return json({ error: "Your account wasn't fully deleted. Please try again." }, 500);
  }
});
