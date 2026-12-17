// POST /api/executive/bookings/decide  { id, action: "approve" | "reject", note }
// approve → approved (the slot is re-checked first; the decision is stamped with name and time)
// reject  → rejected (a note is required)
import { adminClient } from "../supabase.js";
import { requireStaff, audit } from "../staff.js";
import { json, requirePost } from "../http.js";
import { notifyMember } from "../booking-mail.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["executive"]);
  if (!auth) return;
  const db = adminClient();

  const id = String(req.body?.id || "");
  const action = String(req.body?.action || "");
  const note = String(req.body?.note || "").trim().slice(0, 500);
  if (!UUID.test(id)) return json(res, 400, { error: "invalid_id" });
  if (!["approve", "reject"].includes(action)) return json(res, 400, { error: "action_invalid" });
  if (action === "reject" && !note) return json(res, 400, { error: "note_required" });

  const { data: cur } = await db.from("bookings").select("*").eq("id", id).maybeSingle();
  if (!cur) return json(res, 404, { error: "not_found" });
  if (cur.status !== "pending_executive") return json(res, 409, { error: "not_pending_executive" });

  if (action === "approve") {
    const { count } = await db.from("bookings").select("id", { count: "exact", head: true })
      .eq("area_id", cur.area_id).eq("status", "approved")
      .lte("start_date", cur.end_date).gte("end_date", cur.start_date);
    if ((count || 0) > 0) return json(res, 409, { error: "area_taken" });
  }

  const status = action === "approve" ? "approved" : "rejected";
  const now = new Date().toISOString();
  const { error } = await db.from("bookings").update({ status }).eq("id", id).eq("status", "pending_executive");
  if (error) return json(res, 500, { error: "server_error" });

  await db.from("booking_approvals").upsert({
    booking_id: id, stage: "executive", decision: action,
    actor_user: auth.user.id, actor_name: auth.staff.display_name || auth.staff.email,
    decided_at: now, comment: note || null,
  }, { onConflict: "booking_id,stage" });

  await audit(db, auth.user.id, "booking_executive_" + action, "bookings", id, { status: cur.status }, { status, decided_at: now });
  const mail = await notifyMember(db, cur, status, note);
  return json(res, 200, { ok: true, status, mail });
}
