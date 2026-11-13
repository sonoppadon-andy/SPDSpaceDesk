// GET /api/marketing/members  → applications waiting for marketing review
import { adminClient } from "../_lib/supabase.js";
import { requireStaff } from "../_lib/staff.js";
import { json } from "../_lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;

  const { data, error } = await adminClient()
    .from("members")
    .select("id, ref_code, company_name, address, phone, email, tax_id, status, review_note, created_at")
    .in("status", ["pending_marketing", "needs_fix"])
    .order("created_at", { ascending: true });
  if (error) return json(res, 500, { error: "server_error" });

  // mask tax id: only last 4 digits leave the server
  const rows = data.map((m) => ({ ...m, tax_id: "XXXXXXXXX" + m.tax_id.slice(-4) }));
  return json(res, 200, { members: rows });
}
