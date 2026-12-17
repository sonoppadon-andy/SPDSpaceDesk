// GET /api/marketing/bookings → booking requests waiting for marketing (pending_marketing)
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";
import { withFiles } from "../booking-files.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();

  const { data: rows, error } = await db
    .from("bookings")
    .select("id, ref_code, group_code, member_id, event_name, area_id, start_date, end_date, billing_mode, qty, total_area_fee, total_deposit, status, created_at")
    .eq("status", "pending_marketing")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return json(res, 500, { error: "server_error" });

  const memberIds = [...new Set((rows || []).map((r) => r.member_id))];
  const names = {};
  if (memberIds.length) {
    const { data: ms } = await db.from("members").select("id, company_name, ref_code, email").in("id", memberIds);
    for (const m of ms || []) names[m.id] = m;
  }
  const { data: areas } = await db.from("areas").select("id, name");
  const areaName = Object.fromEntries((areas || []).map((a) => [a.id, a.name]));

  return json(res, 200, {
    bookings: await withFiles(db, (rows || []).map((b) => ({
      ...b,
      member: names[b.member_id] || null,
      area_name: areaName[b.area_id] || b.area_id,
    }))),
  });
}
