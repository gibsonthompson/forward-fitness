// The iPhone app loads from capacitor://localhost, so its calls to the live site are cross-origin
// and the phone asks permission first (OPTIONS). Only the app's own origins get a yes.
const ALLOWED = ["capacitor://localhost", "https://forwardfitness.app", "https://www.forwardfitness.app"];

/** Sets the headers. Returns true when the request was only the permission check and is now answered. */
export function cors(req, res) {
  const origin = req.headers && req.headers.origin;
  const ok = ALLOWED.includes(origin);
  if (ok) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  if (req.method !== "OPTIONS") return false;
  if (ok) {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  res.status(ok ? 204 : 403).end();
  return true;
}
