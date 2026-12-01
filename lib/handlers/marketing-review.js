// POST /api/marketing/review  { memberId, action: "approve" | "return" | "reject", note }
// approve → creates the Supabase Auth user (e-mail confirmed) and links it.
// The member row is saved first. An e-mail failure does not undo the approval; it is reported as mail: "failed".
import { adminClient } from "../supabase.js";
import { requireStaff, audit } from "../staff.js";
import { sendMail } from "../mail.js";
import { json, requirePost } from "../http.js";
import { recordMemberStatus } from "../member-history.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findAuthUserByEmail(db, email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) return null;
    const hit = data.users.find((u) => (u.email || "").toLowerCase() === email);
    if (hit) return hit;
  }
  return null;
}

async function safeMail(msg) {
  try { await sendMail(msg); return "sent"; } catch (_) { return "failed"; }
}

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;

  const memberId = String(req.body?.memberId || "");
  const action = String(req.body?.action || "");
  const note = String(req.body?.note || "").trim().slice(0, 500);
  if (!UUID.test(memberId) || !["approve", "return", "reject"].includes(action)) {
    return json(res, 400, { error: "invalid_input" });
  }
  if (action !== "approve" && !note) return json(res, 400, { error: "note_required" });

  const db = adminClient();
  const { data: m } = await db.from("members").select("*").eq("id", memberId).maybeSingle();
  if (!m) return json(res, 404, { error: "not_found" });
  if (!["pending_marketing", "needs_fix"].includes(m.status)) return json(res, 409, { error: "not_reviewable" });

  let mail = "not_sent";

  if (action === "approve") {
    // the bank account copy is needed later to refund the security deposit
    const { count } = await db.from("member_documents")
      .select("id", { count: "exact", head: true })
      .eq("member_id", m.id).eq("kind", "bank_copy");
    if (!count) return json(res, 409, { error: "bank_copy_missing" });

    let userId = m.user_id;
    if (!userId) {
      const existing = await findAuthUserByEmail(db, m.email);
      if (existing) {
        userId = existing.id;
      } else {
        const { data: created, error } = await db.auth.admin.createUser({
          email: m.email, email_confirm: true, app_metadata: { account: "member" },
        });
        if (error || !created?.user) return json(res, 500, { error: "auth_create_failed" });
        userId = created.user.id;
      }
    }
    const { error } = await db.from("members")
      .update({ status: "approved", user_id: userId, approved_at: new Date().toISOString(), review_note: null })
      .eq("id", m.id);
    if (error) return json(res, 500, { error: "server_error" });

    mail = await safeMail({
      to: m.email,
      subject: "SPD Space Desk — อนุมัติการเป็นสมาชิกแล้ว / Membership approved",
      text: `การสมัครของ ${m.company_name} (รหัส ${m.ref_code}) ได้รับการอนุมัติแล้ว\n` +
        `เข้าสู่ระบบด้วยอีเมลนี้และรหัส OTP ที่ระบบจะส่งให้\n\n` +
        `Your membership is approved. Sign in with this e-mail and the OTP we send you.`,
    });
  }

  if (action === "return") {
    const { error } = await db.from("members").update({ status: "needs_fix", review_note: note }).eq("id", m.id);
    if (error) return json(res, 500, { error: "server_error" });
    mail = await safeMail({
      to: m.email,
      subject: "SPD Space Desk — กรุณาแก้ไขข้อมูลการสมัคร / Please update your application",
      text: `รหัส ${m.ref_code}: ${note}\n\nกรุณาเข้าสู่ระบบสมัครเพื่อแก้ไขและส่งใหม่\n\nPlease update and resubmit your application.`,
    });
  }

  if (action === "reject") {
    const { error } = await db.from("members").update({ status: "rejected", review_note: note }).eq("id", m.id);
    if (error) return json(res, 500, { error: "server_error" });
  }

  await recordMemberStatus(db, { memberId: m.id, from: m.status, to: { approve: "approved", return: "needs_fix", reject: "rejected" }[action], action: { approve: "approve", return: "return", reject: "reject" }[action], actorUser: auth.user.id, actorName: auth.staff.display_name || auth.staff.email, note });
  await audit(db, auth.user.id, `member_${action}`, "members", m.id, { status: m.status }, { action, note: note || null });
  return json(res, 200, { ok: true, mail });
}
