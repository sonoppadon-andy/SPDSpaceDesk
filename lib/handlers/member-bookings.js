// GET   /api/member/bookings                 → my booking requests
// POST  /api/member/bookings                 { eventName, items:[{ areaId, startDate, endDate }] } → create (pending)
//        one request may cover several areas: one booking per area, linked by the same group_code
//        (the old single-area body { eventName, areaId, startDate, endDate } is still accepted)
// PATCH /api/member/bookings                 { id, eventName, areaId, startDate, endDate } → edit while pending
import { memberFromRequest, audit } from "../member-auth.js";
import { json } from "../http.js";
import { quoteFor } from "./member-availability.js";
import { withFiles } from "../booking-files.js";

const MAX_AREAS = 10;
// today in Bangkok (YYYY-MM-DD); bookings may not start in the past
const todayBkk = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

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
  if (f.start_date < todayBkk()) return { error: "date_past" };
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
      .select("id, ref_code, group_code, event_name, area_id, start_date, end_date, status, total_area_fee, total_deposit, created_at")
      .eq("member_id", ctx.member.id).order("created_at", { ascending: false }).limit(50);
    if (error) return json(res, 500, { error: "server_error" });
    // marketing's return note, if any, is shown to the member
    // reject reasons too, and the time of the latest decision ("last updated")
    const ids = (data || []).map((b) => b.id);
    const notes = {}, updated = {};
    if (ids.length) {
      const { data: ap } = await ctx.db.from("booking_approvals")
        .select("booking_id, stage, decision, comment, decided_at").in("booking_id", ids);
      for (const a of ap || []) {
        if (!updated[a.booking_id] || a.decided_at > updated[a.booking_id]) updated[a.booking_id] = a.decided_at;
        if (a.stage === "marketing" && a.decision === "return") notes[a.booking_id] = a.comment;
        if (a.decision === "reject") notes[a.booking_id] = a.comment;
      }
    }
    const { data: areas } = await ctx.db.from("areas").select("id, name");
    const areaName = Object.fromEntries((areas || []).map((a) => [a.id, a.name]));
    const rows = await withFiles(ctx.db, (data || []).map((b) => ({
      ...b, area_name: areaName[b.area_id] || b.area_id,
      return_note: notes[b.id] || null, updated_at: updated[b.id] || b.created_at,
    })));
    return json(res, 200, { bookings: rows });
  }

  if (req.method !== "POST" && req.method !== "PATCH") return json(res, 405, { error: "method_not_allowed" });
  const ctx = await memberFromRequest(req, res, ["approved"]);
  if (!ctx) return;
  const { db, member, user } = ctx;
  const f = readInput(req.body);

  if (req.method === "POST") {
    const raw = Array.isArray(req.body?.items) && req.body.items.length
      ? req.body.items
      : [{ areaId: req.body?.areaId, startDate: req.body?.startDate, endDate: req.body?.endDate }];
    if (raw.length > MAX_AREAS) return json(res, 400, { error: "too_many_areas" });
    const items = raw.map((it) => readInput({ eventName: req.body?.eventName, ...it }));
    // the same area twice with overlapping dates in one request
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.area_id === b.area_id && a.start_date <= b.end_date && b.start_date <= a.end_date) return json(res, 400, { error: "duplicate_area" });
    }
    const quotes = [];
    for (let i = 0; i < items.length; i++) {
      const v = await validate(db, items[i]);
      if (v.error) return json(res, v.error === "area_taken" ? 409 : 400, { error: v.error, row: i + 1 });
      quotes.push(v.quote);
    }
    const codes = items.map(() => refCode());
    const groupCode = codes[0];
    const rows = items.map((f, i) => {
      const q = quotes[i];
      return {
        ref_code: codes[i], group_code: groupCode, member_id: member.id, ...f,
        billing_mode: q.plan.mode, qty: q.plan.qty, price_year: q.year,
        quoted_rates: { plan: q.plan, totals: q.totals, extras: q.extras },
        total_area_fee: q.totals.areaFee, list_area_fee: q.totals.areaFee, total_deposit: q.totals.deposit, status: "pending_marketing",
      };
    });
    const { data, error } = await db.from("bookings").insert(rows).select("id, ref_code");
    if (error) return json(res, 500, { error: "server_error" });
    for (const b of data || []) {
      const f = rows.find((r) => r.ref_code === b.ref_code);
      await audit(db, user.id, "booking_create", "bookings", b.id, null, { group: groupCode, area: f.area_id, start: f.start_date, end: f.end_date });
    }
    return json(res, 201, { ok: true, groupCode, refCodes: (data || []).map((b) => b.ref_code),
      totals: quotes.map((q) => q.totals) });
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
    total_area_fee: q.totals.areaFee, list_area_fee: q.totals.areaFee, total_deposit: q.totals.deposit,
    status: "pending_marketing",
  }).eq("id", id).in("status", ["pending_marketing", "returned"]);
  if (error) return json(res, 500, { error: "server_error" });
  await audit(db, user.id, "booking_edit", "bookings", id, { area: cur.area_id, start: cur.start_date, end: cur.end_date }, { area: f.area_id, start: f.start_date, end: f.end_date });
  return json(res, 200, { ok: true, totals: q.totals, extras: q.extras });
}
