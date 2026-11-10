// POST /api/auth/member/verify-otp  { email, code }
// Checks the OTP, then issues a one-time login token_hash that the browser
// exchanges with supabase.auth.verifyOtp(). The token is single-use.
import { adminClient } from "../../_lib/supabase.js";
import { hashCode, safeEqualHex, OTP_MAX_ATTEMPTS } from "../../_lib/otp.js";
import { json, requirePost } from "../../_lib/http.js";

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const email = String(req.body?.email || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  if (!email || !/^\d{6}$/.test(code)) return json(res, 400, { error: "invalid_input" });

  const db = adminClient();
  const { data: otp } = await db
    .from("member_otps")
    .select("id, code_hash, expires_at, attempts")
    .eq("email", email)
    .eq("used", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!otp || new Date(otp.expires_at) < new Date()) {
    return json(res, 400, { error: "otp_expired" });
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    return json(res, 429, { error: "too_many_attempts" });
  }

  await db.from("member_otps").update({ attempts: otp.attempts + 1 }).eq("id", otp.id);

  if (!safeEqualHex(hashCode(email, code), otp.code_hash)) {
    return json(res, 400, { error: "otp_incorrect" });
  }
  await db.from("member_otps").update({ used: true }).eq("id", otp.id);

  // Create a one-time magic-link token for this member and return only its hash.
  const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) return json(res, 500, { error: "server_error" });

  return json(res, 200, { token_hash: data.properties.hashed_token, type: "magiclink" });
}
