// GET /api/reviewer/dashboard → counts for the reviewer desk
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["reviewer"]);
  if (!auth) return;
  const db = adminClient();
  const count = async (filter) => {
    let q = db.from("bookings").select("id", { count: "exact", head: true });
    for (const [k, v] of Object.entries(filter)) q = q.eq(k, v);
    const { count: n } = await q;
    return n || 0;
  };
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: forwardedToday } = await db.from("booking_approvals").select("id", { count: "exact", head: true })
    .eq("stage", "reviewer").eq("decision", "forward").eq("actor_user", auth.user.id).gte("decided_at", since);
  return json(res, 200, {
    waiting: await count({ status: "pending_reviewer" }),
    forwardedToday: forwardedToday || 0,
  });
}
