// Photos on posts, in a private folder. Database rules decide who can open them:
// supabase/migrations/20261226_iron_post_photos.sql.
import { supabase } from "../supabaseClient";

const BUCKET = "iron-post-photos";
const LINK_S = 24 * 3600;
const links = new Map(); // path -> { url, until }

/** Returns the path to keep on the post. */
export async function uploadPostPhoto(userId, blob) {
  const path = userId + "/" + crypto.randomUUID() + ".jpg";
  const r = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (r.error) throw r.error;
  return path;
}

export async function removePostPhoto(path) {
  links.delete(path);
  const r = await supabase.storage.from(BUCKET).remove([path]);
  if (r.error) console.warn("photo not removed", r.error);
}

/** Temporary links for these photos: { path: url }. Missing ones just aren't shown. */
export async function photoLinks(paths) {
  const now = Date.now();
  const need = paths.filter((p) => !(links.has(p) && links.get(p).until > now));
  if (need.length) {
    const r = await supabase.storage.from(BUCKET).createSignedUrls(need, LINK_S);
    if (r.error) console.warn("photos", r.error);
    (r.data || []).forEach((x) => { if (x.signedUrl && !x.error) links.set(x.path, { url: x.signedUrl, until: now + (LINK_S - 3600) * 1000 }); });
  }
  return Object.fromEntries(paths.filter((p) => links.has(p)).map((p) => [p, links.get(p).url]));
}
