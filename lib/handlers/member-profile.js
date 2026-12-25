// POST /api/member/profile (Authorization: Bearer <member session>) — approved members edit their contact details.
//   { op: "phone", phone }               → save a new phone number
//   { op: "email-otp", email }           → send a 6-digit code to the NEW e-mail
//   { op: "email-confirm", email, code } → check the code, then switch the member's e-mail and sign-in e-mail
// The new e-mail is used to sign in from the next time on.
import { memberFromRequest, audit } from "../member-auth.js";
import { json, requirePost } from "../http.js";
import { generateCode, hashCode, safeEqualHex, OTP_TTL_MS, OTP_MAX_ATTEMPTS, OTP_RESEND_COOLDOWN_MS } from "../otp.js";
import { sendMail } from "../mail.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const ctx = await memberFromRequest(req, res, ["approved"]);
  if (!ctx) return;
  const { db, member, user } = ctx;
  const op = String(req.body?.op || "");

  if (op === "phone") {
    const phone = String(req.body?.phone || "").replace(/[\s-]/g, "");
    if (!/^0[0-9]{8,9}$/.test(phone)) return json(res, 400, { error: "phone_invalid" });
    if (phone === member.phone) return json(res, 200, { ok: true, phone });
    const { error } = await db.from("members").update({ phone }).eq("id", member.id);
    if (error) return json(res, 500, { error: "server_error" });
    await audit(db, user.id, "member_phone_change", "members", member.id, { phone: member.phone }, { phone });
    return json(res, 200, { ok: true, phone });
  }

  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!EMAIL.test(email)) return json(res, 400, { error: "email_invalid" });
  if (email === String(member.email || "").toLowerCase()) return json(res, 400, { error: "email_same" });

  // the new e-mail may not belong to another application or member
  const { data: taken } = await db.from("members").select("id").eq("email", email).neq("id", member.id).limit(1).maybeSingle();
  if (taken) return json(res, 409, { error: "email_taken" });

  if (op === "email-otp") {
    const { data: last } = await db.from("member_otps").select("created_at").eq("email", email)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (last && Date.now() - new Date(last.created_at).getTime() < OTP_RESEND_COOLDOWN_MS) return json(res, 429, { error: "otp_cooldown" });
    const code = generateCode();
    const { error } = await db.from("member_otps").insert({ email, code_hash: hashCode(email, code), expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString() });
    if (error) return json(res, 500, { error: "server_error" });
    try {
      await sendMail({
        to: email,
        subject: "SPD Space Desk — ยืนยันอีเมลใหม่ / Confirm your new e-mail",
        text: `รหัสยืนยันอีเมลใหม่ของ ${member.company_name} คือ ${code} (มีอายุ 5 นาที)\n` +
          `ห้ามเปิดเผยรหัสนี้ให้ผู้อื่น\n\nYour code to confirm the new e-mail is ${code} (valid for 5 minutes).`,
      });
    } catch (e) {
      console.error("email_change_mail_failed", String(e?.message || e).slice(0, 200));
      return json(res, 503, { error: "mail_failed" });
    }
    return json(res, 200, { ok: true });
  }

  if (op === "email-confirm") {
    const code = String(req.body?.code || "").trim();
    if (!/^\d{6}$/.test(code)) return json(res, 400, { error: "invalid_input" });
    const { data: otp } = await db.from("member_otps").select("id, code_hash, expires_at, attempts")
      .eq("email", email).eq("used", false).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!otp || new Date(otp.expires_at) < new Date()) return json(res, 400, { error: "otp_expired" });
    if (otp.attempts >= OTP_MAX_ATTEMPTS) return json(res, 429, { error: "too_many_attempts" });
    await db.from("member_otps").update({ attempts: otp.attempts + 1 }).eq("id", otp.id);
    if (!safeEqualHex(hashCode(email, code), otp.code_hash)) return json(res, 400, { error: "otp_incorrect" });
    await db.from("member_otps").update({ used: true }).eq("id", otp.id);

    // sign-in e-mail first: if it is already used by another account, nothing changes
    const { error: authErr } = await db.auth.admin.updateUserById(user.id, { email, email_confirm: true });
    if (authErr) return json(res, 409, { error: "email_taken" });
    const { error } = await db.from("members").update({ email }).eq("id", member.id);
    if (error) return json(res, 500, { error: "server_error" });
    await audit(db, user.id, "member_email_change", "members", member.id, { email: member.email }, { email });
    return json(res, 200, { ok: true, email });
  }

  return json(res, 400, { error: "op_invalid" });
}
