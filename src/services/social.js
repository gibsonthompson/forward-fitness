// Straight into Instagram, Facebook Stories or Messages, in the iPhone app only
// (ios/App/App/SocialPlugin.swift). Everywhere else the share sheet does the job.
//
// Instagram has two ways in. With a photo already chosen, its official story link takes the photo and the
// stats as a sticker. But that link can't leave the photo for later: it fills the space with a flat color.
// So to take the photo in Instagram, the stats are saved to Photos as a see-through picture (and copied),
// and they add them there with the sticker button. Strava does the same.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { blobToBase64 } from "./shareImage";

const Social = registerPlugin("Social");
const HAS = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Social");

/** The apps on this phone we can open: { story, instagram, facebook, messages }. */
export async function socialTargets() {
  if (!HAS) return {};
  try { return await Social.targets(); }
  catch (e) { console.warn("social", e); return {}; }
}

/** background: the photo, as a JPEG. sticker: the stats, as a see-through PNG they can move. */
export async function sendStory(app, background, sticker) {
  return Social.story({ to: app, background: await blobToBase64(background), sticker: await blobToBase64(sticker) });
}
/** app: "instagram" (a post) or "messages". image is the finished picture. */
export async function sendPicture(app, image) { return Social[app]({ image: await blobToBase64(image) }); }

/** Puts the see-through stats in Photos and on the clipboard. Returns whether Photos took it. */
export async function keepSticker(sticker) { return !!(await Social.keep({ sticker: await blobToBase64(sticker) })).saved; }
export async function openInstagramCamera() { return Social.camera(); }

export const canCopy = () => HAS || (typeof ClipboardItem !== "undefined" && !!(navigator.clipboard && navigator.clipboard.write));
/** make(): a promise of the PNG. Safari only allows copying when it's handed the promise straight from the tap. */
export async function copySticker(make) {
  if (HAS) return Social.copy({ sticker: await blobToBase64(await make()) });
  return navigator.clipboard.write([new ClipboardItem({ "image/png": make() })]);
}
