// POST /api/admin/changes/cancel  { id } → only my own pending request
import { adminClient } from "../../_lib/supabase.js";
import { requireStaff, audit } from "../../_lib/staff.js";
import { json, requirePost } from "../../_lib/http.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["admin"]);
  if (!auth) return;

  const id = String(req.body?.id || "");
  if (!UUID.test(id)) return json(res, 400, { error: "invalid_id" });

  const db = adminClient();
  const { data, error } = await db
    .from("change_requests")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("requested_by", auth.user.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return json(res, 500, { error: "server_error" });
  if (!data) return json(res, 409, { error: "not_cancellable" });

  await audit(db, auth.user.id, "change_request_cancel", "change_requests", id, null, { status: "cancelled" });
  return json(res, 200, { ok: true });
}
