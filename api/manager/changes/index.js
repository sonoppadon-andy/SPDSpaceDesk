// GET /api/manager/changes?status=pending → requests with old and new values side by side
import { adminClient } from "../../_lib/supabase.js";
import { requireStaff } from "../../_lib/staff.js";
import { json } from "../../_lib/http.js";

const STATUSES = ["pending", "approved", "rejected", "cancelled", "failed"];

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["manager_admin"]);
  if (!auth) return;

  const status = STATUSES.includes(req.query?.status) ? req.query.status : "pending";
  const { data, error } = await adminClient()
    .from("change_requests")
    .select("id, kind, status, requester_email, reason, payload, old_data, decided_note, created_at, decided_at")
    .eq("status", status)
    .order("created_at", { ascending: status === "pending" })
    .limit(100);
  if (error) return json(res, 500, { error: "server_error" });
  return json(res, 200, { requests: data });
}
