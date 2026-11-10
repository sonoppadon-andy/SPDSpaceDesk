// POST /api/marketing/review  { memberId, action: "approve" | "return" | "reject", note }
// approve  → creates the Supabase Auth user (e-mail confirmed) and links it, so OTP sign-in works
// return   → status needs_fix, note is shown to the member
// reject   → status rejected
import { adminClient } from "../_lib/supabase.js";
import { requireStaff, audit } from "../_lib/staff.js";
import { sendMail } from "../_lib/mail.js";
import { json, requirePost } from "../_lib/http.js";

async function findAuthUserByEmail(db, email) {
  // small volume for now; switch to a dedicated lookup if the member count grows
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) return null;
    const hit = data.users.find((u) => (u.email || "").toLowerCase() === email);
    if (hit) return hit;
  }
  return null;
}

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;

  const memberId = String(req.body?.memberId || "");
  const action = String(req.body?.action || "");
  const note = String(req.body?.note || "").trim();
  if (!memberId || !["approve", "return", "reject"].includes(action)) return json(res, 400, { error: "invalid_input" });
  if (action === "return" && !note) return json(res, 400, { error: "note_required" });

  const db = adminClient();
  const { data: m } = await db.from("members").select("*").eq("id", memberId).maybeSingle();
  if (!m) return json(res, 404, { error: "not_found" });
  if (!["pending_marketing", "needs_fix"].includes(m.status)) return json(res, 409, { error: "not_reviewable" });

  if (action === "approve") {
    let userId = m.user_id;
    if (!userId) {
      const existing = await findAuthUserByEmail(db, m.email);
      if (existing) {
        userId = existing.id;
      } else {
        const { data: created, error } = await db.auth.admin.createUser({
          email: m.email,
          email_confirm: true,
          app_metadata: { account: "member" },
        });
        if (error || !created?.user) return json(res, 500, { error: "auth_create_failed" });
        userId = created.user.id;
      }
    }
    const { error } = await db
      .from("members")
      .update({ status: "approved", user_id: userId, approved_at: new Date().toISOString(), review_note: null })
      .eq("id", m.id);
    if (error) return json(res, 500, { error: "server_error" });

    await sendMail({
      to: m.email,
      subject: "SPD Space Desk — อนุมัติการเป็นสมาชิกแล้ว / Membership approved",
      text:
        `การสมัครของ ${m.company_name} (รหัส ${m.ref_code}) ได้รับการอนุมัติแล้ว\n` +
        `เข้าสู่ระบบด้วยอีเมลนี้และรหัส OTP ที่ระบบจะส่งให้\n\n` +
        `Your membership is approved. Sign in with this e-mail and the OTP we send you.`,
    });
  }

  if (action === "return") {
    await db.from("members").update({ status: "needs_fix", review_note: note }).eq("id", m.id);
    await sendMail({
      to: m.email,
      subject: "SPD Space Desk — กรุณาแก้ไขข้อมูลการสมัคร / Please update your application",
      text: `รหัส ${m.ref_code}: ${note}\n\nกรุณาเข้าสู่ระบบสมัครเพื่อแก้ไขและส่งใหม่\n\nPlease update and resubmit your application.`,
    });
  }

  if (action === "reject") {
    await db.from("members").update({ status: "rejected", review_note: note || null }).eq("id", m.id);
  }

  await audit(db, auth.user.id, `member_${action}`, "members", m.id, { status: m.status }, { action, note: note || null });
  return json(res, 200, { ok: true });
}
