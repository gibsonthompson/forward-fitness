// Short text for dates, durations and volume.
export function fmtVolume(v) {
  if (v >= 1000000) return (v / 1000000).toFixed(1) + "M";
  if (v >= 10000) return Math.round(v / 1000) + "k";
  if (v >= 1000) return (v / 1000).toFixed(1) + "k";
  return String(Math.round(v));
}

export function relTime(iso) {
  const t = new Date(iso).getTime();
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60); if (m < 60) return m + "m ago";
  const h = Math.round(m / 60); if (h < 24) return h + "h ago";
  const d = Math.round(h / 24); if (d < 7) return d + "d ago";
  return new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });
}


export function prettyShort(dateStr) {
  const p = String(dateStr || "").split("-").map(Number);
  if (p.length < 3) return dateStr || "";
  return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString("en", { month: "short", day: "numeric" });
}

export function fmtDur(sec) {
  if (!sec || sec < 1) return "";
  const m = Math.round(sec / 60);
  if (m < 60) return m + " min";
  return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m";
}
