// GET   /api/member/bookings                 → my booking requests
// POST  /api/member/bookings                 { eventName, areaId, startDate, endDate } → create (pending)
// PATCH /api/member/bookings                 { id, eventName, areaId, startDate, endDate } → edit while pending
import { memberFromRequest, audit } from "../member-auth.js";
import { json } from "../http.js";
import { quoteFor } from "./member-availability.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refCode = () => "BK-" + Math.random().toString(36).slice(2, 8).toUpperCase();

function readInput(body) {
  return {
    event_name: String(body?.eventName || "").trim().slice(0, 200),
    area_id: String(body?.areaId || ""),
    start_date: String(body?.startDate || ""),
    end_date: String(body?.endDate || ""),
  };
}

async function validate(db, f) {
  if (!f.event_name) return { error: "event_name_required" };
  if (!DATE.test(f.start_date) || !DATE.test(f.end_date) || f.end_date < f.start_date) return { error: "date_invalid" };
  const { data: a } = await db.from("areas").select("id, active, category").eq("id", f.area_id).maybeSingle();
  if (!a || !a.active || !["primary", "secondary", "minor"].includes(a.category)) return { error: "area_not_found" };

  const q = await quoteFor(db, f.area_id, f.start_date, f.end_date);
  if (q.error) return { error: q.error };

  const { count: taken } = await db.from("bookings").select("id", { count: "exact", head: true })
    .eq("area_id", f.area_id).eq("status", "approved")
    .lte("start_date", f.end_date).gte("end_date", f.start_date);
  if ((taken || 0) > 0) return { error: "area_taken" };
  return { quote: q };
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const ctx = await memberFromRequest(req, res, null);
    if (!ctx) return;
    const { data, error } = await ctx.db.from("bookings")
      .select("id, ref_code, event_name, area_id, start_date, end_date, status, total_area_fee, total_deposit, created_at")
      .eq("member_id", ctx.member.id).order("created_at", { ascending: false }).limit(50);
    if (error) return json(res, 500, { error: "server_error" });
    // marketing's return note, if any, is shown to the member
    const ids = (data || []).filter((b) => b.status === "returned").map((b) => b.id);
    const notes = {};
    if (ids.length) {
      const { data: ap } = await ctx.db.from("booking_approvals")
        .select("booking_id, comment").in("booking_id", ids).eq("stage", "marketing").eq("decision", "return");
      for (const a of ap || []) notes[a.booking_id] = a.comment;
    }
    return json(res, 200, { bookings: (data || []).map((b) => ({ ...b, return_note: notes[b.id] || null })) });
  }

  if (req.method !== "POST" && req.method !== "PATCH") return json(res, 405, { error: "method_not_allowed" });
  const ctx = await memberFromRequest(req, res, ["approved"]);
  if (!ctx) return;
  const { db, member, user } = ctx;
  const f = readInput(req.body);

  if (req.method === "POST") {
    const v = await validate(db, f);
    if (v.error) return json(res, v.error === "area_taken" ? 409 : 400, { error: v.error });
    const q = v.quote;
    const { data, error } = await db.from("bookings").insert({
      ref_code: refCode(),
      member_id: member.id,
      ...f,
      billing_mode: q.plan.mode,
      qty: q.plan.qty,
      price_year: q.year,
      quoted_rates: { plan: q.plan, totals: q.totals, extras: q.extras },
      total_area_fee: q.totals.areaFee,
      total_deposit: q.totals.deposit,
      status: "pending_marketing",
    }).select("id, ref_code").single();
    if (error) return json(res, 500, { error: "server_error" });
    await audit(db, user.id, "booking_create", "bookings", data.id, null, { area: f.area_id, start: f.start_date, end: f.end_date });
    return json(res, 201, { ok: true, id: data.id, refCode: data.ref_code, totals: q.totals, extras: q.extras });
  }

  // PATCH: only while the request is still with marketing
  const id = String(req.body?.id || "");
  if (!UUID.test(id)) return json(res, 400, { error: "invalid_id" });
  const { data: cur } = await db.from("bookings").select("*").eq("id", id).eq("member_id", member.id).maybeSingle();
  if (!cur) return json(res, 404, { error: "not_found" });
  if (!["pending_marketing", "returned"].includes(cur.status)) return json(res, 409, { error: "not_editable" });

  const v = await validate(db, f);
  if (v.error) return json(res, v.error === "area_taken" ? 409 : 400, { error: v.error });
  const q = v.quote;
  const { error } = await db.from("bookings").update({
    ...f,
    billing_mode: q.plan.mode, qty: q.plan.qty, price_year: q.year,
    quoted_rates: { plan: q.plan, totals: q.totals, extras: q.extras },
    total_area_fee: q.totals.areaFee, total_deposit: q.totals.deposit,
    status: "pending_marketing",
  }).eq("id", id).in("status", ["pending_marketing", "returned"]);
  if (error) return json(res, 500, { error: "server_error" });
  await audit(db, user.id, "booking_edit", "bookings", id, { area: cur.area_id, start: cur.start_date, end: cur.end_date }, { area: f.area_id, start: f.start_date, end: f.end_date });
  return json(res, 200, { ok: true, totals: q.totals, extras: q.extras });
}
