// Member sign-up, e-mail OTP sign-in, and the signed-in member's data
import register from "../lib/handlers/register.js";
import requestOtp from "../lib/handlers/request-otp.js";
import verifyOtp from "../lib/handlers/verify-otp.js";
import memberMe from "../lib/handlers/member-me.js";
import { json } from "../lib/http.js";

const ROUTES = { register, "request-otp": requestOtp, "verify-otp": verifyOtp, me: memberMe };

export default function handler(req, res) {
  const fn = ROUTES[req.query?.action];
  if (!fn) return json(res, 404, { error: "not_found" });
  return fn(req, res);
}
