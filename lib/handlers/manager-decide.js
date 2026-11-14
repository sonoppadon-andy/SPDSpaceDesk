// POST /api/manager/changes/decide  { id, decision: "approve" | "reject", note }
// Approve: re-reads the current value. If it changed since the request, nothing is applied.
// Otherwise the server applies the change and records who approved and when.
import { adminClient } from "../supabase.js";
import { requireStaff, audit } from "../staff.js";
import { KINDS, same } from "../changes.js";
import { json, requirePost } from "../http.js";
import { recordMemberStatus } from "../member-history.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["manager_admin"]);
  if (!auth) return;

  const id = String(req.body?.id || "");
  const decision = String(req.body?.decision || "");
  const note = String(req.body?.note || "").trim().slice(0, 500);
  if (!UUID.test(id)) return json(res, 400, { error: "invalid_id" });
  if (!["approve", "reject"].includes(decision)) return json(res, 400, { error: "decision_invalid" });
  if (decision === "reject" && !note) return json(res, 400, { error: "note_required" });

  const db = adminClient();
  const { data: r } = await db.from("change_requests").select("*").eq("id", id).maybeSingle();
  if (!r) return json(res, 404, { error: "not_found" });
  if (r.status !== "pending") return json(res, 409, { error: "not_pending" });
  if (r.requested_by === auth.user.id) return json(res, 403, { error: "self_approval_forbidden" });

  const def = KINDS[r.kind];
  if (!def) return json(res, 409, { error: "kind_not_available" });

  const decidedBy = {
    decided_by: auth.user.id,
    decided_by_email: auth.staff.email,
    decided_at: new Date().toISOString(),
    decided_note: note || null,
  };

  if (decision === "reject") {
    const { error } = await db.from("change_requests")
      .update({ ...decidedBy, status: "rejected" }).eq("id", id).eq("status", "pending");
    if (error) return json(res, 500, { error: "server_error" });
    await audit(db, auth.user.id, "change_request_reject", "change_requests", id, null, { note });
    return json(res, 200, { ok: true, status: "rejected" });
  }

  // approve: the current value must still match what the requester saw
  const current = await def.snapshot(db, r.payload);
  if (!same(current, r.old_data)) {
    await db.from("change_requests")
      .update({ ...decidedBy, status: "failed", decided_note: "ข้อมูลเปลี่ยนไปหลังส่งคำขอ ต้องส่งคำขอใหม่" })
      .eq("id", id).eq("status", "pending");
    await audit(db, auth.user.id, "change_request_conflict", "change_requests", id, r.old_data, current);
    return json(res, 409, { error: "data_changed" });
  }

  try {
    await def.apply(db, r.payload);
  } catch (e) {
    const msg = String(e?.message || "apply_failed").slice(0, 200);
    await db.from("change_requests")
      .update({ ...decidedBy, status: "failed", decided_note: msg })
      .eq("id", id).eq("status", "pending");
    await audit(db, auth.user.id, "change_request_failed", "change_requests", id, null, { error: msg });
    return json(res, 422, { error: msg });
  }

  const { error } = await db.from("change_requests")
    .update({ ...decidedBy, status: "approved", applied_at: new Date().toISOString() })
    .eq("id", id).eq("status", "pending");
  if (error) return json(res, 500, { error: "server_error" });
  if (r.payload?.target === "member" && (r.kind === "user_suspend" || r.kind === "user_restore")) {
    const { data: mem } = await db.from("members").select("id, status").eq("email", r.payload.email).maybeSingle();
    if (mem) await recordMemberStatus(db, { memberId: mem.id, from: r.old_data?.status ?? null, to: mem.status,
      action: r.kind === "user_suspend" ? "suspend" : "restore", actorUser: auth.user.id, actorName: auth.staff.display_name || auth.staff.email, note: r.reason });
  }
  await audit(db, auth.user.id, "change_request_approve", "change_requests", id, r.old_data, r.payload);
  return json(res, 200, { ok: true, status: "approved" });
}
