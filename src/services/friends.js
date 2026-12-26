// Friend stats, leaderboards, blocking and reporting. Every rule is enforced in the database:
// supabase/migrations/20261229_iron_friend_profiles.sql.
import { supabase } from "../supabaseClient";

async function call(name, args) {
  const r = await supabase.rpc(name, args);
  if (r.error) throw r.error;
  return r.data;
}

export const loadBoard = (monday) => call("iron_leaderboard", { p_monday: monday });
/** Null when you aren't friends, { hidden: true } when they keep their stats private. */
export const loadStats = (userId, monday) => call("iron_friend_stats", { p_user: userId, p_monday: monday });
/** The exercises in a posted workout, or null when it's gone. */
export const loadPostPlan = (postId) => call("iron_post_plan", { p_post: postId });
export const blockPerson = (userId) => call("iron_block", { p_user: userId });
export const loadBlocks = () => call("iron_my_blocks");
export async function unblockPerson(userId) {
  const r = await supabase.from("iron_blocks").delete().eq("blocked", userId);
  if (r.error) throw r.error;
}
export const sendReport = ({ kind, target, reason, details }) => call("iron_report", { p_kind: kind, p_target: target, p_reason: reason, p_details: details || null });
