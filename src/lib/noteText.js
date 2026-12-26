/** One line for a notification, in the app and on the lock screen. */
export function noteText(n) {
  const who = "@" + ((n.actor && n.actor.username) || "someone");
  const run = n.post && n.post.kind === "run";
  const what = n.post && n.post.name ? n.post.name : "";
  if (n.kind === "post") return who + (run ? " finished a run" : " finished a workout") + (what ? ": " + what : "");
  if (n.kind === "like") return who + " gave you Props" + (what ? " for " + what : "");
  if (n.kind === "comment") return who + " commented" + (what ? " on " + what : "");
  if (n.kind === "friend_request") return who + " wants to be friends";
  return who + " accepted your friend request";
}
