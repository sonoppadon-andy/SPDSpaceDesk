// GET /api/admin/catalog?year=2026 → everything the admin screens need, in one call
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["admin"]);
  if (!auth) return;
  const db = adminClient();
  const year = Number(req.query?.year) || new Date().getUTCFullYear();

  const [staff, members, years, areas, items, prev, codes, discounts, layouts, refs] = await Promise.all([
    db.from("staff_roles").select("email, role, display_name, active").order("email"),
    db.from("members").select("id, company_name, email, status").order("company_name").limit(300),
    db.from("price_lists").select("year, status").order("year"),
    db.from("areas").select("id, name, floor, sqm, category, active").order("id"),
    db.from("price_list_items").select("area_id, day_rate, half_day_rate, week_rate, month_rate, day_deposit, week_deposit").eq("year", year),
    db.from("price_list_items").select("area_id, day_rate, half_day_rate, week_rate, month_rate, day_deposit, week_deposit").eq("year", year - 1),
    db.from("revenue_codes").select("*").order("key"),
    db.from("discounts").select("*").order("created_at", { ascending: false }),
    db.from("area_layouts").select("area_id, path, filename, mime, updated_at"),
    db.from("reference_docs").select("id, name, filename, mime, active, created_at").order("created_at", { ascending: false }),
  ]);

  // short-lived links so the admin tables can show each layout
  const layoutRows = layouts.data || [];
  let links = [];
  if (layoutRows.length) {
    const { data } = await db.storage.from("layouts").createSignedUrls(layoutRows.map((l) => l.path), 600);
    links = data || [];
  }
  const layoutsOut = layoutRows.map(({ path, ...l }, i) => ({ ...l, url: links[i]?.signedUrl || null }));

  return json(res, 200, {
    year,
    staff: staff.data || [],
    members: members.data || [],
    priceYears: years.data || [],
    areas: areas.data || [],
    prices: items.data || [],
    previousPrices: prev.data || [],
    revenueCodes: codes.data || [],
    discounts: discounts.data || [],
    layouts: layoutsOut,
    referenceDocs: refs.data || [],
  });
}
