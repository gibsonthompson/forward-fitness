// Invite links: https://forwardfitness.app/invite/<username>. site/invite.html remembers who sent the
// link in "ff-invite", and the app offers to add them once the person is signed in.
import { cleanUsername } from "./username";

const KEY = "ff-invite";
const MAX_AGE = 30 * 864e5;

export function inviteUrl(username) {
  return "https://forwardfitness.app/invite/" + encodeURIComponent(cleanUsername(username));
}

/** The username that invited them, or null. It's forgotten as it's read, so they're asked once. */
export function takeInvite(now = Date.now()) {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    localStorage.removeItem(KEY);
    const from = v && now - v.at < MAX_AGE ? cleanUsername(v.from) : "";
    return from.length >= 3 && from.length <= 40 ? from : null;
  } catch (e) { return null; }
}
