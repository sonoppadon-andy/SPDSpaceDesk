// GET /api/marketing/dashboard → counts for the marketing desk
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
  return json(res, 200, {
    members_waiting: await count("members", { status: ["pending_marketing", "needs_fix"] }),
    bookings_waiting: await count("bookings", { status: "pending_marketing" }),
    bookings_with_reviewer: await count("bookings", { status: "pending_reviewer" }),
    bookings_returned: await count("bookings", { status: "returned" }),
    bookings_approved: await count("bookings", { status: "approved" }),
  });
}
