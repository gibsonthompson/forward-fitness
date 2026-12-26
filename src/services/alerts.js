// Alerts on the lock screen, in the iPhone app only. One iPhone permission covers both kinds:
// the end of a rest (set on the phone itself) and friends' activity (sent by api/push.js).
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { PushNotifications } from "@capacitor/push-notifications";
import { supabase } from "../supabaseClient";

export const HAS_ALERTS = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("LocalNotifications");
const REST_ID = 1;
let token = null;

/** "granted", "denied", "prompt" (not asked yet) or "none" (not the iPhone app). */
export async function alertStatus() {
  if (!HAS_ALERTS) return "none";
  try {
    const p = (await LocalNotifications.checkPermissions()).display;
    return p === "granted" || p === "denied" ? p : "prompt";
  } catch (e) { return "prompt"; }
}

/** Shows Apple's question if it hasn't been answered yet. Apple only allows asking once. */
export async function askForAlerts() {
  let s = await alertStatus();
  if (s === "prompt") {
    try { s = (await LocalNotifications.requestPermissions()).display; } catch (e) { return "prompt"; }
    if (s === "granted") PushNotifications.register().catch(() => {});
  }
  return s;
}

/** Connect this phone to the signed-in person. onOpen(postId or null) runs when they tap an alert. */
export function connectAlerts({ onOpen, onArrive }) {
  if (!HAS_ALERTS) return () => {};
  let live = true;
  const subs = [
    PushNotifications.addListener("registration", async (t) => {
      token = t.value;
      const r = await supabase.rpc("iron_push_register", { p_token: token });
      if (r.error) console.warn("alerts", r.error);
    }),
    PushNotifications.addListener("registrationError", (e) => console.warn("alerts", e)),
    PushNotifications.addListener("pushNotificationReceived", () => { if (live) onArrive(); }),
    PushNotifications.addListener("pushNotificationActionPerformed", (a) => { if (live) onOpen((a.notification && a.notification.data && a.notification.data.post_id) || null); }),
  ];
  // Apple can change the phone's address, so register every time the app opens.
  alertStatus().then((s) => { if (live && s === "granted") PushNotifications.register().catch(() => {}); });
  return () => { live = false; subs.forEach((s) => Promise.resolve(s).then((h) => h.remove()).catch(() => {})); };
}

/** Before signing out, so the next person on this phone doesn't get these alerts. */
export async function disconnectAlerts() {
  if (!HAS_ALERTS || !token) return;
  const t = token; token = null;
  try { await supabase.rpc("iron_push_forget", { p_token: t }); } catch (e) { /* offline: the next sign-in takes the phone over */ }
}

let queue = Promise.resolve(); // one change at a time, or a cancel can land before the alert it should remove
/** Alert when this rest ends. Null cancels it. "rest" is the alert with a Set Done button (LiveCardPlugin.swift). */
export function setRestAlert(rest, text) {
  if (!HAS_ALERTS) return queue;
  queue = queue.then(async () => {
    await LocalNotifications.cancel({ notifications: [{ id: REST_ID }] });
    if (!rest || rest.endsAt < Date.now() + 1000) return;
    if ((await alertStatus()) !== "granted") return;
    await LocalNotifications.schedule({ notifications: [{ id: REST_ID, title: "Rest Is Over", body: text || "Time for your next set.", actionTypeId: "rest", sound: "default", schedule: { at: new Date(rest.endsAt) } }] });
  }).catch((e) => console.warn("rest alert", e));
  return queue;
}
