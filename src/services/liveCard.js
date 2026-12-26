// The workout card on the lock screen, in the iPhone app only (iOS 17 and newer). It's drawn by
// ios/App/Live and remembers taps itself, because the page is asleep while the phone is locked.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { restText } from "../lib/liveCard";

const LiveCard = registerPlugin("LiveCard");
export const HAS_CARD = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("LiveCard");
let last = ""; // the card as last sent, since every keystroke in a workout asks for an update
const warn = (e) => console.warn("lock screen card", e);
const MAX_AGE_MS = 6 * 3600e3; // a workout left open since yesterday shouldn't come back to the lock screen

export function showWorkoutCard(card) {
  if (!HAS_CARD) return;
  if (!card || Date.now() - card.startedAt > MAX_AGE_MS) { endWorkoutCard(); return; }
  const now = JSON.stringify(card);
  if (now === last) return;
  last = now;
  LiveCard.workout(card).catch(warn);
}
/** For the alert at the end of a rest. */
export const nextSetText = () => restText(last ? JSON.parse(last) : null);
export function setCardRest(rest) {
  if (HAS_CARD) LiveCard.rest(rest ? { endsAt: rest.endsAt, total: rest.total } : {}).catch(warn);
}
export function endWorkoutCard() {
  if (!HAS_CARD) return;
  last = "";
  LiveCard.end().catch(warn);
}

/** onTaps({ taps, edits, restTouched, rest, restOn?, finishedAt? }) for anything done on the lock screen, now and each time they come back. */
export function watchCard(owner, onTaps) {
  if (!HAS_CARD) return () => {};
  // The phone hands taps over once, so they're always passed on, even if this watcher was just stopped.
  const take = () => LiveCard.take({ owner }).then((r) => { if (r.taps.length || r.edits.length || r.restTouched || r.restOn != null || r.finishedAt) { last = ""; onTaps(r); } }).catch(warn);
  const visible = () => { if (document.visibilityState === "visible") take(); };
  const sub = LiveCard.addListener("tapped", take);
  document.addEventListener("visibilitychange", visible);
  take();
  return () => { document.removeEventListener("visibilitychange", visible); Promise.resolve(sub).then((h) => h.remove()).catch(() => {}); };
}
