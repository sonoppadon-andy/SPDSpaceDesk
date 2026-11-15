// GET /api/marketing/member-history?q=&limit=  → status history of members, newest first
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();
  const limit = Math.min(Number(req.query?.limit) || 200, 500);

  const { data: rows, error } = await db
    .from("member_status_history")
    .select("id, member_id, from_status, to_status, action, actor_name, note, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return json(res, 500, { error: "server_error" });

  const ids = [...new Set((rows || []).map((r) => r.member_id))];
  const names = {};
  if (ids.length) {
    const { data: ms } = await db.from("members").select("id, company_name, ref_code").in("id", ids);
    for (const m of ms || []) names[m.id] = m;
  }
  return json(res, 200, {
    history: (rows || []).map((r) => ({ ...r, company: names[r.member_id]?.company_name || "-", ref_code: names[r.member_id]?.ref_code || "-" })),
  });
}
