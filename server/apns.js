// Sends alerts to iPhones through Apple. Needs APNS_KEY (the text of the .p8 file) and APNS_KEY_ID.
import http2 from "node:http2";
import { createPrivateKey, sign } from "node:crypto";

const HOST = "https://api.push.apple.com"; // TestFlight and the App Store both use this one
const TEAM = "26PM95Y7F2";
const TOPIC = "app.forwardfitness";

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
let cached = null; // Apple wants the same pass reused for 20 to 60 minutes

export function apnsReady() { return !!(process.env.APNS_KEY && process.env.APNS_KEY_ID); }

export function pass(now = Date.now()) {
  if (cached && now - cached.at < 40 * 60e3) return cached.jwt;
  const key = createPrivateKey(process.env.APNS_KEY.replace(/\\n/g, "\n"));
  const head = b64({ alg: "ES256", kid: process.env.APNS_KEY_ID.trim() }) + "." + b64({ iss: TEAM, iat: Math.floor(now / 1000) });
  const jwt = head + "." + sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  cached = { jwt, at: now };
  return jwt;
}

/** Sends one alert to each phone. Returns [{ token, status, reason }]. */
export async function sendAlerts(tokens, payload, host = HOST) {
  const client = http2.connect(host);
  const failed = new Promise((_, no) => client.on("error", no));
  failed.catch(() => {}); // each send reports it
  const body = JSON.stringify(payload);
  const one = (token) => Promise.race([failed, new Promise((resolve, reject) => {
    const req = client.request({
      ":method": "POST", ":path": "/3/device/" + token, authorization: "bearer " + pass(),
      "apns-topic": TOPIC, "apns-push-type": "alert", "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 6 * 3600),
    });
    let status = 0, text = "";
    req.setEncoding("utf8");
    req.setTimeout(8000, () => { req.close(); reject(new Error("timeout")); });
    req.on("response", (h) => { status = h[":status"]; });
    req.on("data", (d) => { text += d; });
    req.on("error", reject);
    req.on("end", () => {
      let reason = "";
      try { reason = text ? JSON.parse(text).reason : ""; } catch (e) { /* not JSON */ }
      resolve({ token, status, reason });
    });
    req.end(body);
  })]).catch((e) => ({ token, status: 0, reason: String((e && e.message) || e) }));
  try { return await Promise.all(tokens.map(one)); }
  finally { client.close(); }
}
