// GET /api/executive/dashboard → counts for the executive desk
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["executive"]);
  if (!auth) return;
  const db = adminClient();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();

  const { count: waiting } = await db.from("bookings").select("id", { count: "exact", head: true }).eq("status", "pending_executive");
  const { count: approvedMonth } = await db.from("booking_approvals").select("id", { count: "exact", head: true })
    .eq("stage", "executive").eq("decision", "approve").gte("decided_at", monthStart);
  const { count: approvedToday } = await db.from("booking_approvals").select("id", { count: "exact", head: true })
    .eq("stage", "executive").eq("decision", "approve").gte("decided_at", dayStart);
  return json(res, 200, { waiting: waiting || 0, approvedToday: approvedToday || 0, approvedThisMonth: approvedMonth || 0 });
}
