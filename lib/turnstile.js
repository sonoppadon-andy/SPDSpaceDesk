// Verify a Cloudflare Turnstile token on the server. Client-side checks are not enough.
// Optional: TURNSTILE_HOSTNAMES (comma-separated) — when set, the token must come from one of these hostnames.
import { requireEnv } from "./env.js";

export async function verifyTurnstile(token, remoteIp) {
  if (!token || token.length > 2048) return false;
  let data;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        secret: requireEnv("TURNSTILE_SECRET_KEY"),
        response: token,
        ...(remoteIp ? { remoteip: remoteIp } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`siteverify_http_${res.status}`);
    data = await res.json();
  } catch (e) {
    console.error("turnstile_verify_failed", String(e?.message || e).slice(0, 200));
    return false;
  }
  if (data.success !== true) {
    // Cloudflare error codes (e.g. invalid-input-secret, timeout-or-duplicate) show the cause in Vercel logs.
    console.error("turnstile_rejected", JSON.stringify(data["error-codes"] || []));
    return false;
  }
  const allowed = (process.env.TURNSTILE_HOSTNAMES || "").split(",").map((h) => h.trim()).filter(Boolean);
  if (allowed.length && !allowed.includes(data.hostname)) {
    console.error("turnstile_hostname_mismatch", String(data.hostname).slice(0, 100));
    return false;
  }
  return true;
}
