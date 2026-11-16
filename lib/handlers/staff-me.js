// GET /api/staff/me  (Authorization: Bearer <supabase access token>)
// Called after Azure AD sign-in. Returns the staff role for this user, or 403.
//  - the session must come from the Azure provider (never from member OTP)
//  - the e-mail must exist in staff_roles and be active
//  - the first login binds user_id; later logins must match the bound user
import { adminClient } from "../supabase.js";
import { isAzureUser } from "../session-kind.js";
import { getAuthUser } from "../auth.js";
import { json } from "../http.js";
import { isStaffEmail } from "../domains.js";
import { getMaintenance } from "../maintenance.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });

  const user = await getAuthUser(req);
  if (!user) return json(res, 401, { error: "not_signed_in" });

  // Staff must come through Azure AD, not e-mail OTP used by members.
  if (!isAzureUser(user)) return json(res, 403, { error: "not_sso_session" });

  const email = String(user.email || "").toLowerCase();
  if (!isStaffEmail(email)) return json(res, 403, { error: "not_staff" });

  const db = adminClient();
  const { data: staff } = await db
    .from("staff_roles")
    .select("id, user_id, email, role, display_name, active")
    .eq("email", email)
    .maybeSingle();

  if (!staff || !staff.active) return json(res, 403, { error: "not_staff" });
  if (!["admin", "manager_admin"].includes(staff.role)) {
    const m = await getMaintenance(db);
    if (m.enabled) return json(res, 503, { error: "maintenance", message: m.message });
  }

  if (staff.user_id && staff.user_id !== user.id) {
    // someone else is using this e-mail: refuse and do not rebind
    return json(res, 403, { error: "identity_mismatch" });
  }
  if (!staff.user_id) {
    const { error } = await db
      .from("staff_roles")
      .update({ user_id: user.id })
      .eq("id", staff.id)
      .is("user_id", null);
    if (error) return json(res, 500, { error: "server_error" });
  }

  return json(res, 200, { email: staff.email, role: staff.role, displayName: staff.display_name });
}
