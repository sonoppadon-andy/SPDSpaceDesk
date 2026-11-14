// GET  /api/admin/changes         → my requests
// POST /api/admin/changes         { kind, payload, reason } → create a pending request
import { adminClient } from "../supabase.js";
import { requireStaff, audit } from "../staff.js";
import { KINDS } from "../changes.js";
import { json, requirePost } from "../http.js";

export default async function handler(req, res) {
  const auth = await requireStaff(req, res, ["admin"]);
  if (!auth) return;
  const db = adminClient();

  if (req.method === "GET") {
    const { data, error } = await db
      .from("change_requests")
      .select("id, kind, status, reason, decided_note, payload, old_data, created_at, decided_at, applied_at")
      .eq("requested_by", auth.user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return json(res, 500, { error: "server_error" });
    return json(res, 200, { requests: data });
  }

  if (!requirePost(req, res)) return;
  const kind = String(req.body?.kind || "");
  const def = KINDS[kind];
  if (!def) return json(res, 400, { error: "kind_not_available" });

  const v = def.validate(req.body?.payload || {});
  if (v.error) return json(res, 400, { error: v.error });

  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  if (!reason) return json(res, 400, { error: "reason_required" });

  const old = await def.snapshot(db, v.data);
  if (["user_suspend", "user_restore", "staff_update"].includes(kind) && !old) return json(res, 404, { error: "not_found" });
  if (kind === "staff_create" && old) return json(res, 409, { error: "already_exists" });

  const { data, error } = await db
    .from("change_requests")
    .insert({
      requested_by: auth.user.id,
      requester_email: auth.staff.email,
      requester_role: auth.staff.role,
      kind,
      payload: v.data,
      old_data: old,
      reason,
      status: "pending",
    })
    .select("id")
    .single();
  if (error) return json(res, 500, { error: "server_error" });

  await audit(db, auth.user.id, "change_request_create", "change_requests", data.id, null, { kind });
  return json(res, 201, { ok: true, id: data.id });
}
