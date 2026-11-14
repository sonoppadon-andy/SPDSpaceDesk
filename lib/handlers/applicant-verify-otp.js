// POST /api/applicant/verify-otp  { refCode, email, code } → { token } for 30 minutes
import { adminClient } from "../supabase.js";
import { hashCode, safeEqualHex, OTP_MAX_ATTEMPTS } from "../otp.js";
import { signApplicant } from "../applicant-token.js";
import { json, requirePost } from "../http.js";

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const refCode = String(req.body?.refCode || "").trim().toUpperCase();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  if (!refCode || !email || !/^\d{6}$/.test(code)) return json(res, 400, { error: "invalid_input" });

  const db = adminClient();
  const { data: m } = await db.from("members").select("id, company_name, ref_code, status")
    .eq("ref_code", refCode).eq("email", email).in("status", ["pending_marketing", "needs_fix"]).maybeSingle();
  if (!m) return json(res, 400, { error: "otp_incorrect" });

  const { data: otp } = await db.from("member_otps").select("id, code_hash, expires_at, attempts")
    .eq("email", email).eq("used", false).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!otp || new Date(otp.expires_at) < new Date()) return json(res, 400, { error: "otp_expired" });
  if (otp.attempts >= OTP_MAX_ATTEMPTS) return json(res, 429, { error: "too_many_attempts" });

  await db.from("member_otps").update({ attempts: otp.attempts + 1 }).eq("id", otp.id);
  if (!safeEqualHex(hashCode(email, code), otp.code_hash)) return json(res, 400, { error: "otp_incorrect" });
  await db.from("member_otps").update({ used: true }).eq("id", otp.id);

  return json(res, 200, { token: signApplicant(m.id), member: { company_name: m.company_name, ref_code: m.ref_code, status: m.status } });
}
