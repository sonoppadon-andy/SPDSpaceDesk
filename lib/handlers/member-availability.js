// GET /api/member/availability                     → bookable areas
// GET /api/member/availability?area&start&end      → free / taken / queued, and the price quote
// Only counts are returned for other customers' bookings. No names or events.
import { memberFromRequest } from "../member-auth.js";
import { json } from "../http.js";
import { countWeekdays, billingPlan, computeTotals, invoiceExtras } from "../pricing.js";

const BOOKABLE = ["primary", "secondary", "minor"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function quoteFor(db, areaId, start, end) {
  const weekdays = countWeekdays(start, end);
  if (weekdays <= 0) return { error: "no_billable_days" };
  const plan = billingPlan(weekdays);
  const year = Number(start.slice(0, 4));

  const { data: list } = await db.from("price_lists").select("year").eq("year", year).eq("status", "published").maybeSingle();
  if (!list) return { error: "price_list_not_available" };

  const { data: item } = await db
    .from("price_list_items")
    .select("day_rate, day_deposit, week_rate, week_deposit")
    .eq("year", year).eq("area_id", areaId).maybeSingle();
  if (!item) return { error: "area_price_not_set" };

  const rates = { dayRate: item.day_rate, dayDep: item.day_deposit, weekRate: item.week_rate, weekDep: item.week_deposit };
  const totals = computeTotals(plan, rates);
  const extras = invoiceExtras(totals.areaFee);
  return { weekdays, plan, year, totals, extras };
}

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const ctx = await memberFromRequest(req, res, ["approved"]);
  if (!ctx) return;
  const { db } = ctx;

  const area = String(req.query?.area || "");
  if (!area) {
    const { data, error } = await db.from("areas").select("id, name, floor, sqm, category")
      .eq("active", true).in("category", BOOKABLE).order("id");
    if (error) return json(res, 500, { error: "server_error" });
    return json(res, 200, { areas: data || [] });
  }

  const start = String(req.query?.start || "");
  const end = String(req.query?.end || "");
  if (!DATE.test(start) || !DATE.test(end) || end < start) return json(res, 400, { error: "date_invalid" });

  const { data: a } = await db.from("areas").select("id, active, category").eq("id", area).maybeSingle();
  if (!a || !a.active || !BOOKABLE.includes(a.category)) return json(res, 404, { error: "area_not_found" });

  const { count: taken } = await db.from("bookings").select("id", { count: "exact", head: true })
    .eq("area_id", area).eq("status", "approved").lte("start_date", end).gte("end_date", start);
  const { count: queued } = await db.from("bookings").select("id", { count: "exact", head: true })
    .eq("area_id", area).in("status", ["pending_marketing", "pending_reviewer", "pending_executive"])
    .lte("start_date", end).gte("end_date", start);

  const quote = await quoteFor(db, area, start, end);
  return json(res, 200, {
    free: (taken || 0) === 0,
    queued: queued || 0,
    quote: quote.error ? null : quote,
    quoteError: quote.error || null,
  });
}
