// POST /api/marketing/bookings/decide
//   { id, action: "forward" | "return" | "reject", note?, areaId?, startDate?, endDate? }
// Marketing may adjust area and dates (re-quoted and re-checked) before forwarding.
// forward → pending_reviewer; return → returned (member edits and resubmits); reject → rejected.
import { adminClient } from "../supabase.js";
import { requireStaff, audit } from "../staff.js";
import { json, requirePost } from "../http.js";
import { quoteFor } from "./member-availability.js";
import { notifyMember } from "../booking-mail.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();

  const id = String(req.body?.id || "");
  const action = String(req.body?.action || "");
  const note = String(req.body?.note || "").trim().slice(0, 500);
  if (!UUID.test(id)) return json(res, 400, { error: "invalid_id" });
  if (!["forward", "return", "reject"].includes(action)) return json(res, 400, { error: "action_invalid" });
  if (action !== "forward" && !note) return json(res, 400, { error: "note_required" });

  const { data: cur } = await db.from("bookings").select("*").eq("id", id).maybeSingle();
  if (!cur) return json(res, 404, { error: "not_found" });
  if (cur.status !== "pending_marketing") return json(res, 409, { error: "not_pending_marketing" });

  // optional adjustment by marketing
  let patch = {};
  const areaId = String(req.body?.areaId || cur.area_id);
  const startDate = String(req.body?.startDate || cur.start_date);
  const endDate = String(req.body?.endDate || cur.end_date);
  const changed = areaId !== cur.area_id || startDate !== cur.start_date || endDate !== cur.end_date;
  if (changed && action === "forward") {
    if (!DATE.test(startDate) || !DATE.test(endDate) || endDate < startDate) return json(res, 400, { error: "date_invalid" });
    const q = await quoteFor(db, areaId, startDate, endDate);
    if (q.error) return json(res, 400, { error: q.error });
    patch = {
      area_id: areaId, start_date: startDate, end_date: endDate,
      billing_mode: q.plan.mode, qty: q.plan.qty, price_year: q.year,
      quoted_rates: { plan: q.plan, totals: q.totals, extras: q.extras },
      total_area_fee: q.totals.areaFee, list_area_fee: q.totals.areaFee, total_deposit: q.totals.deposit,
    };
  }

  // the slot must still be free of approved bookings when moving forward
  if (action === "forward") {
    const a = patch.area_id || cur.area_id, s = patch.start_date || cur.start_date, e = patch.end_date || cur.end_date;
    const { count } = await db.from("bookings").select("id", { count: "exact", head: true })
      .eq("area_id", a).eq("status", "approved").lte("start_date", e).gte("end_date", s);
    if ((count || 0) > 0) return json(res, 409, { error: "area_taken" });
  }

  // round 7: an offer below the price list needs marketing's supporting document on the request
  if (action === "forward" && !changed && Number(cur.total_area_fee) < Number(cur.list_area_fee ?? cur.total_area_fee)) {
    const { count } = await db.from("booking_files").select("id", { count: "exact", head: true })
      .eq("group_code", cur.group_code || cur.ref_code).eq("purpose", "price_approval");
    if (!(count || 0)) return json(res, 400, { error: "price_file_required" });
  }

  const status = { forward: "pending_reviewer", return: "returned", reject: "rejected" }[action];
  const { error } = await db.from("bookings")
    .update({ ...patch, status })
    .eq("id", id).eq("status", "pending_marketing");
  if (error) return json(res, 500, { error: "server_error" });

  // record the marketing decision (name and time are stamped by the server)
  await db.from("booking_approvals").upsert({
    booking_id: id,
    stage: "marketing",
    decision: action,
    actor_user: auth.user.id,
    actor_name: auth.staff.display_name || auth.staff.email,
    decided_at: new Date().toISOString(),
    comment: note || null,
  }, { onConflict: "booking_id,stage" });

  await audit(db, auth.user.id, "booking_marketing_" + action, "bookings", id,
    { status: cur.status }, { status, area: patch.area_id || cur.area_id });
  const mail = action === "forward" ? "not_sent" : await notifyMember(db, cur, status, note);
  return json(res, 200, { ok: true, status, mail });
}
