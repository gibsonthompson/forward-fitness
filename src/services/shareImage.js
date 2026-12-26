// Sharing and saving the workout image. The iPhone app uses Apple's share sheet, which also has
// Save Image. The web uses the browser's share, or a download when there isn't one.
import { Capacitor } from "@capacitor/core";

export const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1]);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function nativeSheet(blob, name, text) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const file = await Filesystem.writeFile({ path: name, data: await blobToBase64(blob), directory: Directory.Cache });
  try { await Share.share(Object.assign({ files: [file.uri] }, text ? { text } : {})); }
  catch (e) { if (!/cancel/i.test((e && e.message) || "")) throw e; } // closing the sheet is fine
}

/** Returns "shared" (a sheet was shown) or "downloaded". */
export async function shareImage(blob, name, text) {
  if (Capacitor.isNativePlatform()) { await nativeSheet(blob, name, text); return "shared"; }
  const file = new File([blob], name, { type: blob.type || "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "ForwardFit", text }); } catch (e) { /* closed */ }
    return "shared";
  }
  download(blob, name);
  return "downloaded";
}

export async function saveImage(blob, name) {
  if (Capacitor.isNativePlatform()) { await nativeSheet(blob, name); return "shared"; }
  download(blob, name);
  return "downloaded";
}
