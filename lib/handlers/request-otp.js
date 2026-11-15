// POST /api/auth/member/request-otp  { email, turnstileToken }
// Sends a 6-digit OTP to an approved member's e-mail. Always answers generically
// so the response does not reveal which e-mails are registered.
import { adminClient } from "../supabase.js";
import { verifyTurnstile } from "../turnstile.js";
import { generateCode, hashCode, OTP_TTL_MS, OTP_RESEND_COOLDOWN_MS } from "../otp.js";
import { sendMail } from "../mail.js";
import { json, requirePost } from "../http.js";
import { getMaintenance } from "../maintenance.js";

const GENERIC = { ok: true, message: "หากอีเมลนี้ลงทะเบียนไว้ ระบบได้ส่งรหัส OTP แล้ว / If registered, an OTP has been sent." };

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  if ((await getMaintenance()).enabled) return json(res, 503, { error: "maintenance" });
  const email = String(req.body?.email || "").trim().toLowerCase();
  const token = String(req.body?.turnstileToken || "");
  if (!email || !email.includes("@")) return json(res, 400, { error: "invalid_email" });

  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim();
  if (!(await verifyTurnstile(token, ip))) return json(res, 400, { error: "captcha_failed" });

  const db = adminClient();

  // Only approved members with a linked auth user can sign in.
  const { data: member } = await db
    .from("members")
    .select("id, user_id, status")
    .eq("email", email)
    .eq("status", "approved")
    .maybeSingle();
  if (!member || !member.user_id) return json(res, 200, GENERIC);

  // Cooldown: one OTP per minute per e-mail.
  const { data: last } = await db
    .from("member_otps")
    .select("created_at")
    .eq("email", email)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last && Date.now() - new Date(last.created_at).getTime() < OTP_RESEND_COOLDOWN_MS) {
    return json(res, 200, GENERIC);
  }

  const code = generateCode();
  const { error } = await db.from("member_otps").insert({
    email,
    code_hash: hashCode(email, code),
    expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
  });
  if (error) return json(res, 500, { error: "server_error" });

  try {
  await sendMail({
    to: email,
    subject: "SPD Space Desk — รหัส OTP เข้าสู่ระบบ / Sign-in OTP",
    text:
      `รหัส OTP ของท่านคือ ${code} (มีอายุ 5 นาที)\n` +
      `ห้ามเปิดเผยรหัสนี้ให้ผู้อื่น ทีมงานจะไม่ขอรหัสนี้ทางโทรศัพท์หรือแชท\n\n` +
      `Your OTP is ${code} (valid for 5 minutes). Never share it.`,
  });
  } catch (e) {
    // Keep the OTP row so the cause can be traced; tell the browser that mail failed.
    console.error("otp_mail_failed", String(e?.message || e).slice(0, 200));
    return json(res, 503, { error: "mail_failed" });
  }

  return json(res, 200, GENERIC);
}
