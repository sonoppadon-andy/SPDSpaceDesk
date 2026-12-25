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

  // round 7: history of rejected requests (any stage) and rejected applications, newest first
  const { data: rejB } = await db.from("bookings").select("id, ref_code, event_name, area_id, member_id, created_at").eq("status", "rejected")
    .order("created_at", { ascending: false }).limit(200);
  const rejIds = (rejB || []).map((b) => b.id);
  const rejDec = {};
  if (rejIds.length) {
    const { data: ap } = await db.from("booking_approvals").select("booking_id, stage, actor_name, decided_at, comment")
      .in("booking_id", rejIds).eq("decision", "reject");
    for (const a of ap || []) rejDec[a.booking_id] = a;
  }
  const rejMemberIds = [...new Set((rejB || []).map((b) => b.member_id).filter((id) => !company[id]))];
  if (rejMemberIds.length) {
    const { data: ms } = await db.from("members").select("id, company_name").in("id", rejMemberIds);
    for (const m of ms || []) company[m.id] = m.company_name;
  }
  const { data: areaRows } = await db.from("areas").select("id, name");
  const areaName = Object.fromEntries((areaRows || []).map((a) => [a.id, a.name]));
  const { data: rejM } = await db.from("member_status_history").select("member_id, actor_name, note, created_at")
    .eq("action", "reject").order("created_at", { ascending: false }).limit(200);
  const rmIds = [...new Set((rejM || []).map((h) => h.member_id))];
  const mInfo = {};
  if (rmIds.length) {
    const { data: ms } = await db.from("members").select("id, company_name, ref_code").in("id", rmIds);
    for (const m of ms || []) mInfo[m.id] = m;
  }
  const rejectedList = [
    ...(rejB || []).map((b) => {
      const d = rejDec[b.id] || {};
      return { type: "booking", ref_code: b.ref_code, title: b.event_name, company: company[b.member_id] || "-", area: areaName[b.area_id] || b.area_id,
        stage: d.stage || "-", actor_name: d.actor_name || "-", reason: d.comment || "", at: d.decided_at || b.created_at };
    }),
    ...(rejM || []).map((h) => ({ type: "member", ref_code: mInfo[h.member_id]?.ref_code || "-", title: "ใบสมัครสมาชิก", company: mInfo[h.member_id]?.company_name || "-",
      area: "-", stage: "marketing", actor_name: h.actor_name || "-", reason: h.note || "", at: h.created_at })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));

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
    rejected_items: rejectedList,
    rejected_total: rejectedList.length,
  });
}
