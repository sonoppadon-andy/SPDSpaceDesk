// Member sign-up and e-mail OTP sign-in
import register from "../lib/handlers/register.js";
import requestOtp from "../lib/handlers/request-otp.js";
import verifyOtp from "../lib/handlers/verify-otp.js";
import { json } from "../lib/http.js";

const ROUTES = { register, "request-otp": requestOtp, "verify-otp": verifyOtp };

export default function handler(req, res) {
  const fn = ROUTES[req.query?.action];
  if (!fn) return json(res, 404, { error: "not_found" });
  return fn(req, res);
}
