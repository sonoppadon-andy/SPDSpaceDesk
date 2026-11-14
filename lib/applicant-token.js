// Short-lived token for an applicant (not yet approved) who signed in with reference code + e-mail OTP.
// Signed with OTP_SECRET; valid 30 minutes; carries only the member id.
import crypto from "node:crypto";
import { requireEnv } from "./env.js";

const TTL_MS = 30 * 60 * 1000;
const sign = (payload) => crypto.createHmac("sha256", requireEnv("OTP_SECRET")).update(payload).digest("base64url");

export function signApplicant(memberId) {
  const payload = Buffer.from(JSON.stringify({ m: memberId, e: Date.now() + TTL_MS })).toString("base64url");
  return payload + "." + sign(payload);
}

export function verifyApplicant(token) {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const { m, e } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return Date.now() > e ? null : m;
  } catch (_) { return null; }
}
