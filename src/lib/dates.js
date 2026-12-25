// Dates are plain YYYY-MM-DD strings in the phone's own time zone.
export function dayStr(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export function shiftDate(s, n) {
  const p = s.split("-").map(Number);
  return dayStr(new Date(p[0], p[1] - 1, p[2] + n));
}
/** Miles in the US, UK and Liberia, km elsewhere. */
export function defaultUnits() {
  const lang = (typeof navigator !== "undefined" && navigator.language) || "en-US";
  return /-(US|GB|LR)$/i.test(lang) || lang === "en" ? "mi" : "km";
}
