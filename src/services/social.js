// Straight into Instagram, Facebook Stories or Messages, in the iPhone app only
// (ios/App/App/SocialPlugin.swift). Everywhere else the share sheet does the job.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { blobToBase64 } from "./shareImage";

const Social = registerPlugin("Social");
const HAS = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Social");
const ALL = [["story", "IG Story"], ["instagram", "Instagram"], ["facebook", "FB Story"], ["messages", "Messages"]];

/** The apps on this phone we can open: [[id, label]]. */
export async function socialTargets() {
  if (!HAS) return [];
  try { const t = await Social.targets(); return ALL.filter(([id]) => t[id]); }
  catch (e) { console.warn("social", e); return []; }
}

/**
 * parts: { image, sticker, background? }, all blobs. image is the finished picture as a JPEG. Stories
 * get the stats as a sticker they can move, on the photo or on blue.
 */
export async function sendTo(id, parts) {
  if (id === "story" || id === "facebook") {
    const o = { to: id === "facebook" ? "facebook" : "instagram", sticker: await blobToBase64(parts.sticker), top: "#1A73E8", bottom: "#0C3AA0" };
    if (parts.background) o.background = await blobToBase64(parts.background);
    return Social.story(o);
  }
  return Social[id]({ image: await blobToBase64(parts.image) });
}
