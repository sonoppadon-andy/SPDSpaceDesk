// Writes one row to member_status_history for every member status change.
export async function recordMemberStatus(db, { memberId, from, to, action, actorUser = null, actorName = null, note = null }) {
  const { error } = await db.from("member_status_history").insert({
    member_id: memberId, from_status: from ?? null, to_status: to, action,
    actor_user: actorUser, actor_name: actorName, note: note || null,
  });
  if (error) console.error("member_history_failed", String(error.message).slice(0, 200));
}
