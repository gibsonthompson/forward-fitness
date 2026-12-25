/** Usernames: lowercase letters, numbers, dots, dashes and underscores. */
export function cleanUsername(u) { return (u || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, ""); }
