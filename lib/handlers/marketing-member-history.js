// GET /api/marketing/member-history?limit=      → status history of members, newest first
// GET /api/marketing/member-history?member=<id>  → one applicant's history (the "ดูประวัติใบสมัคร" list)
// Each row carries from_at: when the member entered the earlier status (the previous history row).
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();
  const limit = Math.min(Number(req.query?.limit) || 200, 500);

  const one = String(req.query?.member || "");
  if (one && !/^[0-9a-f-]{36}$/i.test(one)) return json(res, 400, { error: "invalid_id" });
  let q = db.from("member_status_history")
    .select("id, member_id, from_status, to_status, action, actor_name, note, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (one) q = q.eq("member_id", one);
  const { data: rows, error } = await q;
  if (error) return json(res, 500, { error: "server_error" });

  // when each member entered the earlier status = the created_at of their previous row
  const ids0 = [...new Set((rows || []).map((r) => r.member_id))];
  const prevAt = {};
  if (ids0.length) {
    const { data: all } = await db.from("member_status_history").select("id, member_id, created_at")
      .in("member_id", ids0).order("created_at", { ascending: true });
    const last = {};
    for (const h of all || []) { prevAt[h.id] = last[h.member_id] || null; last[h.member_id] = h.created_at; }
  }

  const ids = [...new Set((rows || []).map((r) => r.member_id))];
  const names = {};
  if (ids.length) {
    const { data: ms } = await db.from("members").select("id, company_name, ref_code").in("id", ids);
    for (const m of ms || []) names[m.id] = m;
  }
  return json(res, 200, {
    history: (rows || []).map((r) => ({ ...r, from_at: r.from_status ? (prevAt[r.id] || null) : null, company: names[r.member_id]?.company_name || "-", ref_code: names[r.member_id]?.ref_code || "-" })),
  });
}
