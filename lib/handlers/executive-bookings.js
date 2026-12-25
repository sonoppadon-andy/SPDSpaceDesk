// GET /api/executive/bookings → requests the reviewer has forwarded (pending_executive), with both earlier decisions
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";
import { withFiles } from "../booking-files.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["executive"]);
  if (!auth) return;
  const db = adminClient();

  const { data: rows, error } = await db.from("bookings")
    .select("id, ref_code, group_code, member_id, event_name, area_id, start_date, end_date, billing_mode, qty, total_area_fee, list_area_fee, added_by_marketing, total_deposit, created_at")
    .eq("status", "pending_executive").order("created_at", { ascending: false }).limit(200);
  if (error) return json(res, 500, { error: "server_error" });

  const ids = (rows || []).map((r) => r.id);
  const memberIds = [...new Set((rows || []).map((r) => r.member_id))];
  const company = {}, areaName = {}, decisions = {};
  if (memberIds.length) {
    const { data: ms } = await db.from("members").select("id, company_name, ref_code").in("id", memberIds);
    for (const m of ms || []) company[m.id] = m;
  }
  const { data: areas } = await db.from("areas").select("id, name");
  for (const a of areas || []) areaName[a.id] = a.name;
  if (ids.length) {
    const { data: ap } = await db.from("booking_approvals").select("booking_id, stage, decision, actor_name, decided_at, comment")
      .in("booking_id", ids).in("stage", ["marketing", "reviewer"]);
    for (const a of ap || []) (decisions[a.booking_id] ||= {})[a.stage] = a;
  }

  return json(res, 200, {
    bookings: await withFiles(db, (rows || []).map((b) => ({
      ...b,
      member: company[b.member_id] || null,
      area_name: areaName[b.area_id] || b.area_id,
      decisions: decisions[b.id] || {},
    })), { staff: true }),
  });
}
