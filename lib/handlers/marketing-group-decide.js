// POST /api/marketing/bookings/group
//   { groupCode, action: "forward" | "return" | "reject", note?,
//     rows?:    [{ id?, areaId, startDate, endDate, offerFee, remove? }],   // forward only
//     charges?: [{ kind: "electricity" | "other", label, billing: "flat" | "meter" | "fixed", amount }] }  // forward only
// Marketing reviews one request (all areas with the same group_code that are waiting for marketing).
//  forward: rows may change area / dates / offered price (ex-VAT), marketing may add areas (added_by_marketing)
//           or take a customer's area out (that booking is closed as rejected, no e-mail).
//           An offered price below the price list needs a "price_approval" file on the request first.
//           Electricity and other charges replace the request's charges. Every kept area → pending_reviewer.
//  return / reject: every waiting area of the request → returned / rejected, the member gets one e-mail.
import { adminClient } from "../supabase.js";
import { requireStaff, audit } from "../staff.js";
import { json, requirePost } from "../http.js";
import { quoteFor } from "./member-availability.js";
import { notifyMember } from "../booking-mail.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BOOKABLE = ["primary", "secondary", "minor"];
const MAX_AREAS = 10, MAX_CHARGES = 20;
const todayBkk = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const refCode = () => "BK-" + Math.random().toString(36).slice(2, 8).toUpperCase();
const money = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1e9 ? Math.round(n * 100) / 100 : null; };

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();
  const actorName = auth.staff.display_name || auth.staff.email;

  const groupCode = String(req.body?.groupCode || "").toUpperCase();
  const action = String(req.body?.action || "");
  const note = String(req.body?.note || "").trim().slice(0, 500);
  if (!/^[A-Z0-9-]{4,40}$/.test(groupCode)) return json(res, 400, { error: "invalid_id" });
  if (!["forward", "return", "reject"].includes(action)) return json(res, 400, { error: "action_invalid" });
  if (action !== "forward" && !note) return json(res, 400, { error: "note_required" });

  const { data: cur } = await db.from("bookings").select("*").eq("group_code", groupCode).eq("status", "pending_marketing");
  if (!cur || !cur.length) return json(res, 409, { error: "not_pending_marketing" });
  const byId = Object.fromEntries(cur.map((b) => [b.id, b]));
  const now = new Date().toISOString();
  const stamp = (id, decision, comment) => db.from("booking_approvals").upsert({
    booking_id: id, stage: "marketing", decision, actor_user: auth.user.id, actor_name: actorName, decided_at: now, comment: comment || null,
  }, { onConflict: "booking_id,stage" });

  // ----- return / reject the whole request -----
  if (action !== "forward") {
    const status = action === "return" ? "returned" : "rejected";
    const ids = cur.map((b) => b.id);
    const { error } = await db.from("bookings").update({ status }).in("id", ids).eq("status", "pending_marketing");
    if (error) return json(res, 500, { error: "server_error" });
    for (const id of ids) {
      await stamp(id, action, note);
      await audit(db, auth.user.id, "booking_marketing_" + action, "bookings", id, { status: "pending_marketing" }, { status });
    }
    const mail = await notifyMember(db, cur[0], status, note);
    return json(res, 200, { ok: true, status, count: ids.length, mail });
  }

  // ----- forward: check every row first, change nothing until all rows pass -----
  const input = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (input.length > MAX_AREAS + cur.length) return json(res, 400, { error: "too_many_areas" });
  const seen = new Set();
  const plan = [];   // { kind: "keep" | "new" | "drop", id?, f?, quote?, offer? }
  for (const [i, r] of input.entries()) {
    const id = r?.id ? String(r.id) : null;
    if (id && (!UUID.test(id) || !byId[id] || seen.has(id))) return json(res, 400, { error: "row_invalid", row: i + 1 });
    if (id) seen.add(id);
    if (r?.remove) { if (id) plan.push({ kind: "drop", id }); continue; }
    const old = id ? byId[id] : null;
    const f = { area_id: String(r?.areaId || old?.area_id || ""), start_date: String(r?.startDate || old?.start_date || ""), end_date: String(r?.endDate || old?.end_date || "") };
    if (!DATE.test(f.start_date) || !DATE.test(f.end_date) || f.end_date < f.start_date) return json(res, 400, { error: "date_invalid", row: i + 1 });
    const changed = !old || old.area_id !== f.area_id || old.start_date !== f.start_date || old.end_date !== f.end_date;
    if (changed && f.start_date < todayBkk()) return json(res, 400, { error: "date_past", row: i + 1 });
    plan.push({ kind: old ? "keep" : "new", id, f, changed, offerRaw: r?.offerFee, row: i + 1 });
  }
  // areas not mentioned stay as they are
  for (const b of cur) if (!seen.has(b.id)) plan.push({ kind: "keep", id: b.id, f: { area_id: b.area_id, start_date: b.start_date, end_date: b.end_date }, changed: false, offerRaw: b.total_area_fee });

  const kept = plan.filter((p) => p.kind !== "drop");
  if (!kept.length) return json(res, 400, { error: "no_area_left" });
  if (kept.filter((p) => p.kind === "new").length > MAX_AREAS) return json(res, 400, { error: "too_many_areas" });
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
    const a = kept[i].f, b = kept[j].f;
    if (a.area_id === b.area_id && a.start_date <= b.end_date && b.start_date <= a.end_date) return json(res, 400, { error: "duplicate_area", row: kept[j].row || null });
  }

  const ids = [...new Set(kept.map((p) => p.f.area_id))];
  const { data: areaRows } = await db.from("areas").select("id, active, category").in("id", ids);
  const okArea = new Set((areaRows || []).filter((a) => a.active && BOOKABLE.includes(a.category)).map((a) => a.id));
  let below = false;
  for (const p of kept) {
    if (!okArea.has(p.f.area_id)) return json(res, 400, { error: "area_not_found", row: p.row || null });
    const q = await quoteFor(db, p.f.area_id, p.f.start_date, p.f.end_date);
    if (q.error) return json(res, 400, { error: q.error, row: p.row || null });
    const { count } = await db.from("bookings").select("id", { count: "exact", head: true })
      .eq("area_id", p.f.area_id).eq("status", "approved").lte("start_date", p.f.end_date).gte("end_date", p.f.start_date);
    if ((count || 0) > 0) return json(res, 409, { error: "area_taken", row: p.row || null });
    const offer = p.offerRaw === undefined || p.offerRaw === null || p.offerRaw === "" ? q.totals.areaFee : money(p.offerRaw);
    if (offer === null) return json(res, 400, { error: "price_invalid", row: p.row || null });
    p.quote = q; p.offer = offer;
    if (offer < q.totals.areaFee) below = true;
  }

  // charges
  const rawCharges = Array.isArray(req.body?.charges) ? req.body.charges : null;
  let charges = null;
  if (rawCharges) {
    if (rawCharges.length > MAX_CHARGES) return json(res, 400, { error: "too_many_charges" });
    charges = [];
    for (const c of rawCharges) {
      const kind = String(c?.kind || ""), billing = String(c?.billing || "fixed");
      const label = String(c?.label || (kind === "electricity" ? "ค่าไฟ" : "")).trim().slice(0, 120);
      const amount = money(c?.amount);
      if (!["electricity", "other"].includes(kind) || !["flat", "meter", "fixed"].includes(billing) || !label || amount === null) return json(res, 400, { error: "charge_invalid" });
      charges.push({ group_code: groupCode, kind, label, billing, amount, created_by: auth.user.id, created_by_name: actorName });
    }
  }

  // a price below the price list needs a supporting document on the request
  if (below) {
    const { count } = await db.from("booking_files").select("id", { count: "exact", head: true })
      .eq("group_code", groupCode).eq("purpose", "price_approval");
    if (!(count || 0)) return json(res, 400, { error: "price_file_required" });
  }

  // ----- apply -----
  const base = cur[0];
  const fields = (p) => ({
    area_id: p.f.area_id, start_date: p.f.start_date, end_date: p.f.end_date,
    billing_mode: p.quote.plan.mode, qty: p.quote.plan.qty, price_year: p.quote.year,
    quoted_rates: { plan: p.quote.plan, totals: p.quote.totals, extras: p.quote.extras, offer: p.offer },
    list_area_fee: p.quote.totals.areaFee, total_area_fee: p.offer, total_deposit: p.quote.totals.deposit,
  });
  const forwarded = [];
  for (const p of plan.filter((x) => x.kind === "drop")) {
    const b = byId[p.id];
    if (b.added_by_marketing) await db.from("bookings").delete().eq("id", b.id).eq("status", "pending_marketing");
    else {
      await db.from("bookings").update({ status: "rejected" }).eq("id", b.id).eq("status", "pending_marketing");
      await stamp(b.id, "reject", "การตลาดนำพื้นที่นี้ออกจากคำขอ" + (note ? " · " + note : ""));
    }
    await audit(db, auth.user.id, "booking_marketing_remove_area", "bookings", b.id, { area: b.area_id }, null);
  }
  for (const p of kept.filter((x) => x.kind === "keep")) {
    const { error } = await db.from("bookings").update({ ...fields(p), status: "pending_reviewer" }).eq("id", p.id).eq("status", "pending_marketing");
    if (error) return json(res, 500, { error: "server_error" });
    forwarded.push(p.id);
  }
  const fresh = kept.filter((x) => x.kind === "new").map((p) => ({
    ref_code: refCode(), group_code: groupCode, member_id: base.member_id, event_name: base.event_name,
    ...fields(p), added_by_marketing: true, status: "pending_reviewer",
  }));
  if (fresh.length) {
    const { data: ins, error } = await db.from("bookings").insert(fresh).select("id, ref_code");
    if (error) return json(res, 500, { error: "server_error" });
    for (const b of ins || []) forwarded.push(b.id);
  }
  if (charges) {
    await db.from("booking_charges").delete().eq("group_code", groupCode);
    if (charges.length) {
      const { error } = await db.from("booking_charges").insert(charges);
      if (error) return json(res, 500, { error: "server_error" });
    }
  }
  for (const id of forwarded) {
    await stamp(id, "forward", note);
    await audit(db, auth.user.id, "booking_marketing_forward", "bookings", id, { status: "pending_marketing" }, { status: "pending_reviewer", group: groupCode });
  }
  return json(res, 200, { ok: true, status: "pending_reviewer", count: forwarded.length, below_list: below, mail: "not_sent" });
}
