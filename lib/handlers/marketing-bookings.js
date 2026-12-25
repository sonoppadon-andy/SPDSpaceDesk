// GET /api/marketing/bookings                 → booking requests waiting for marketing (pending_marketing),
//                                                with each group's files, price-approval files and charges, plus the bookable areas
// GET /api/marketing/bookings?area&start&end  → price-list quote and availability for one area (marketing edits a row)
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";
import { withFiles } from "../booking-files.js";
import { quoteFor } from "./member-availability.js";

const BOOKABLE = ["primary", "secondary", "minor"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();

  const area = String(req.query?.area || "");
  if (area) {
    const start = String(req.query?.start || ""), end = String(req.query?.end || "");
    if (!DATE.test(start) || !DATE.test(end) || end < start) return json(res, 400, { error: "date_invalid" });
    const exclude = String(req.query?.exclude || "");
    const q = db.from("bookings").select("id", { count: "exact", head: true })
      .eq("area_id", area).eq("status", "approved").lte("start_date", end).gte("end_date", start);
    const { count: taken } = await q;
    const quote = await quoteFor(db, area, start, end);
    return json(res, 200, { free: (taken || 0) === 0, quote: quote.error ? null : quote, quoteError: quote.error || null, exclude: exclude || null });
  }

  const { data: rows, error } = await db
    .from("bookings")
    .select("id, ref_code, group_code, member_id, event_name, area_id, start_date, end_date, billing_mode, qty, total_area_fee, list_area_fee, added_by_marketing, total_deposit, status, created_at")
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
  const { data: areas } = await db.from("areas").select("id, name, floor, category, active");
  const areaName = Object.fromEntries((areas || []).map((a) => [a.id, a.name]));
  const bookable = (areas || []).filter((a) => a.active && BOOKABLE.includes(a.category))
    .map((a) => ({ id: a.id, name: a.name, floor: a.floor })).sort((x, y) => x.id.localeCompare(y.id));

  return json(res, 200, {
    areas: bookable,
    bookings: await withFiles(db, (rows || []).map((b) => ({
      ...b,
      member: names[b.member_id] || null,
      area_name: areaName[b.area_id] || b.area_id,
    })), { staff: true }),
  });
}
