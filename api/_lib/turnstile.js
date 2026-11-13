// Verify a Cloudflare Turnstile token on the server. Client-side checks are not enough.
import { requireEnv } from "./env.js";

export async function verifyTurnstile(token, remoteIp) {
  if (!token) return false;
  const body = new URLSearchParams({
    secret: requireEnv("TURNSTILE_SECRET_KEY"),
    response: token,
    ...(remoteIp ? { remoteip: remoteIp } : {}),
  });
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
  });
  const data = await res.json();
  return data.success === true;
}
