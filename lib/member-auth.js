// Resolve the signed-in member from the Supabase access token.
// Staff (Azure) sessions and inactive members are refused.
import { adminClient } from "./supabase.js";
import { json } from "./http.js";

export async function memberFromRequest(req, res, allowed) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) { json(res, 401, { error: "not_signed_in" }); return null; }

  const db = adminClient();
  const { data: au, error } = await db.auth.getUser(token);
  if (error || !au?.user) { json(res, 401, { error: "not_signed_in" }); return null; }
  if (au.user.app_metadata?.provider === "azure") { json(res, 403, { error: "staff_session" }); return null; }

  const { data: member } = await db.from("members").select("*").eq("user_id", au.user.id).maybeSingle();
  if (!member) { json(res, 404, { error: "not_member" }); return null; }
  if (["suspended", "rejected"].includes(member.status)) { json(res, 403, { error: "member_inactive" }); return null; }
  if (allowed && !allowed.includes(member.status)) { json(res, 409, { error: "wrong_status", status: member.status }); return null; }
  return { db, user: au.user, member };
}

export async function audit(db, actor, action, entity, id, before, after) {
  await db.from("audit_log").insert({
    actor_user: actor, action, entity, entity_id: String(id),
    before_data: before ?? null, after_data: after ?? null,
  });
}
