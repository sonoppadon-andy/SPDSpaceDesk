// OTP helpers. Codes are never stored in plain text: only an HMAC is saved.
import crypto from "node:crypto";
import { requireEnv } from "./env.js";

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

export function generateCode() {
  // 6 digits, uniformly random
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCode(email, code) {
  return crypto
    .createHmac("sha256", requireEnv("OTP_SECRET"))
    .update(`${email.toLowerCase()}:${code}`)
    .digest("hex");
}

export function safeEqualHex(a, b) {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}
