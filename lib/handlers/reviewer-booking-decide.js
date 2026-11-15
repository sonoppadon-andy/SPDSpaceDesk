// POST /api/reviewer/bookings/decide  { id, action: "forward" | "return", note }
// forward → pending_executive (the executive decides next)
// return  → pending_marketing (marketing checks again). The note is internal and is not shown to the member.
import { adminClient } from "../supabase.js";
import { requireStaff, audit } from "../staff.js";
import { json, requirePost } from "../http.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["reviewer"]);
  if (!auth) return;
  const db = adminClient();

  const id = String(req.body?.id || "");
  const action = String(req.body?.action || "");
  const note = String(req.body?.note || "").trim().slice(0, 500);
  if (!UUID.test(id)) return json(res, 400, { error: "invalid_id" });
  if (!["forward", "return"].includes(action)) return json(res, 400, { error: "action_invalid" });
  if (action === "return" && !note) return json(res, 400, { error: "note_required" });

  const { data: cur } = await db.from("bookings").select("*").eq("id", id).maybeSingle();
  if (!cur) return json(res, 404, { error: "not_found" });
  if (cur.status !== "pending_reviewer") return json(res, 409, { error: "not_pending_reviewer" });

  if (action === "forward") {
    const { count } = await db.from("bookings").select("id", { count: "exact", head: true })
      .eq("area_id", cur.area_id).eq("status", "approved")
      .lte("start_date", cur.end_date).gte("end_date", cur.start_date);
    if ((count || 0) > 0) return json(res, 409, { error: "area_taken" });
  }

  const status = action === "forward" ? "pending_executive" : "pending_marketing";
  const { error } = await db.from("bookings").update({ status }).eq("id", id).eq("status", "pending_reviewer");
  if (error) return json(res, 500, { error: "server_error" });

  await db.from("booking_approvals").upsert({
    booking_id: id, stage: "reviewer", decision: action,
    actor_user: auth.user.id, actor_name: auth.staff.display_name || auth.staff.email,
    decided_at: new Date().toISOString(), comment: note || null,
  }, { onConflict: "booking_id,stage" });

  await audit(db, auth.user.id, "booking_reviewer_" + action, "bookings", id, { status: cur.status }, { status });
  return json(res, 200, { ok: true, status });
}
