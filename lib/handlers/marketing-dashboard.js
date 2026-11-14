// GET /api/marketing/dashboard → counts, monthly booking requests for the current year, and recent requests
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();

  const count = async (table, filter) => {
    let q = db.from(table).select("id", { count: "exact", head: true });
    for (const [k, v] of Object.entries(filter)) q = Array.isArray(v) ? q.in(k, v) : q.eq(k, v);
    const { count: n } = await q;
    return n || 0;
  };

  const year = new Date().getUTCFullYear();
  const { data: yearRows } = await db.from("bookings").select("created_at")
    .gte("created_at", `${year}-01-01T00:00:00Z`).lt("created_at", `${year + 1}-01-01T00:00:00Z`);
  const monthly = Array(12).fill(0);
  for (const r of yearRows || []) monthly[new Date(r.created_at).getUTCMonth()]++;

  // items for the table: applications waiting for marketing, and booking requests by stage
  const { data: pendingMembers } = await db.from("members")
    .select("id, ref_code, company_name, email, status, created_at")
    .in("status", ["pending_marketing", "needs_fix"])
    .order("created_at", { ascending: false }).limit(100);
  const { data: bookingRows } = await db.from("bookings")
    .select("id, ref_code, event_name, area_id, start_date, end_date, status, created_at, member_id")
    .in("status", ["pending_marketing", "pending_reviewer", "approved"])
    .order("created_at", { ascending: false }).limit(150);
  const memberIds = [...new Set((bookingRows || []).map((b) => b.member_id))];
  const company = {};
  if (memberIds.length) {
    const { data: ms } = await db.from("members").select("id, company_name").in("id", memberIds);
    for (const m of ms || []) company[m.id] = m.company_name;
  }
  const items = [
    ...(pendingMembers || []).map((m) => ({ type: "member", id: m.id, ref_code: m.ref_code, title: m.company_name, detail: m.email, status: m.status, created_at: m.created_at })),
    ...(bookingRows || []).map((b) => ({ type: "booking", id: b.id, ref_code: b.ref_code, title: b.event_name, detail: (company[b.member_id] || "-") + " · " + b.area_id + " · " + b.start_date + " ถึง " + b.end_date, status: b.status, created_at: b.created_at })),
  ];

  const approved = await count("bookings", { status: "approved" });
  const rejected = await count("bookings", { status: "rejected" });

  return json(res, 200, {
    year,
    members_waiting: await count("members", { status: ["pending_marketing", "needs_fix"] }),
    bookings_waiting: await count("bookings", { status: "pending_marketing" }),
    bookings_with_reviewer: await count("bookings", { status: "pending_reviewer" }),
    bookings_returned: await count("bookings", { status: "returned" }),
    bookings_approved: approved,
    bookings_rejected: rejected,
    monthly,
    items,
  });
}
