// Authorise a staff request: valid Azure SSO session + active staff_roles row with an allowed role.
import { adminClient } from "./supabase.js";
import { getAuthUser } from "./auth.js";
import { json } from "./http.js";

export async function requireStaff(req, res, allowedRoles) {
  const user = await getAuthUser(req);
  if (!user) { json(res, 401, { error: "not_signed_in" }); return null; }
  if (user.app_metadata?.provider !== "azure") { json(res, 403, { error: "not_sso_session" }); return null; }

  const { data: staff } = await adminClient()
    .from("staff_roles")
    .select("id, email, role, display_name, user_id, active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!staff || !staff.active) { json(res, 403, { error: "not_staff" }); return null; }
  if (!allowedRoles.includes(staff.role)) { json(res, 403, { error: "forbidden_role" }); return null; }
  return { user, staff };
}

export async function audit(db, actorUser, action, entity, entityId, before, after) {
  await db.from("audit_log").insert({
    actor_user: actorUser, action, entity, entity_id: String(entityId),
    before_data: before ?? null, after_data: after ?? null,
  });
}
