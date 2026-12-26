// Share a link: Apple's share sheet on the iPhone, the browser's share or a copied link on the web.
import { Capacitor } from "@capacitor/core";

/** Returns "shared", "copied" or "closed". Throws if the link couldn't be shared or copied. */
export async function shareLink({ title, text, url }) {
  try {
    if (Capacitor.isNativePlatform()) {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title, text, url });
      return "shared";
    }
    if (navigator.share) { await navigator.share({ title, text, url }); return "shared"; }
  } catch (e) {
    if ((e && e.name === "AbortError") || /cancel/i.test((e && e.message) || "")) return "closed";
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
