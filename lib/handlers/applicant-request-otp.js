// POST /api/applicant/request-otp  { refCode, email, turnstileToken }
// Sends a sign-in code only when reference code and e-mail match an open application.
// Always answers generically so it does not reveal which applications exist.
import { adminClient } from "../supabase.js";
import { verifyTurnstile } from "../turnstile.js";
import { generateCode, hashCode, OTP_TTL_MS, OTP_RESEND_COOLDOWN_MS } from "../otp.js";
import { sendMail } from "../mail.js";
import { json, requirePost } from "../http.js";
import { getMaintenance } from "../maintenance.js";

const GENERIC = { ok: true, message: "หากรหัสอ้างอิงและอีเมลตรงกับใบสมัคร ระบบได้ส่งรหัส OTP แล้ว / If they match an application, an OTP has been sent." };

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  if ((await getMaintenance()).enabled) return json(res, 503, { error: "maintenance" });
  const refCode = String(req.body?.refCode || "").trim().toUpperCase();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const token = String(req.body?.turnstileToken || "");
  if (!refCode || !email.includes("@")) return json(res, 400, { error: "invalid_input" });

  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim();
  if (!(await verifyTurnstile(token, ip))) return json(res, 400, { error: "captcha_failed" });

  const db = adminClient();
  const { data: m } = await db.from("members").select("id, company_name")
    .eq("ref_code", refCode).eq("email", email).in("status", ["pending_marketing", "needs_fix"]).maybeSingle();
  if (!m) return json(res, 200, GENERIC);

  const { data: last } = await db.from("member_otps").select("created_at").eq("email", email)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (last && Date.now() - new Date(last.created_at).getTime() < OTP_RESEND_COOLDOWN_MS) return json(res, 200, GENERIC);

  const code = generateCode();
  const { error } = await db.from("member_otps").insert({
    email, code_hash: hashCode(email, code), expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
  });
  if (error) return json(res, 500, { error: "server_error" });

  try {
    await sendMail({
      to: email,
      subject: "SPD Space Desk — รหัส OTP ตรวจสอบสถานะใบสมัคร / Application status OTP",
      text: `รหัส OTP ของท่านคือ ${code} (มีอายุ 5 นาที)\n` +
        `ห้ามเปิดเผยรหัสนี้ให้ผู้อื่น ทีมงานจะไม่ขอรหัสนี้ทางโทรศัพท์หรือแชท\n\n` +
        `Your OTP is ${code} (valid for 5 minutes). Never share it.`,
    });
  } catch (e) {
    console.error("applicant_otp_mail_failed", String(e?.message || e).slice(0, 200));
    return json(res, 503, { error: "mail_failed" });
  }
  return json(res, 200, GENERIC);
}
