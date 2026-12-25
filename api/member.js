// Member sign-up, e-mail OTP sign-in, and the signed-in member's own data
import register from "../lib/handlers/register.js";
import requestOtp from "../lib/handlers/request-otp.js";
import verifyOtp from "../lib/handlers/verify-otp.js";
import memberMe from "../lib/handlers/member-me.js";
import memberResubmit from "../lib/handlers/member-resubmit.js";
import memberDocs from "../lib/handlers/member-docs.js";
import memberAvailability from "../lib/handlers/member-availability.js";
import memberBookings from "../lib/handlers/member-bookings.js";
import memberBookingFiles from "../lib/handlers/member-booking-files.js";
import applicantRequestOtp from "../lib/handlers/applicant-request-otp.js";
import applicantVerifyOtp from "../lib/handlers/applicant-verify-otp.js";
import applicantMe from "../lib/handlers/applicant-me.js";
import memberProfile from "../lib/handlers/member-profile.js";
import { json } from "../lib/http.js";

const ROUTES = {
  register,
  "request-otp": requestOtp,
  "verify-otp": verifyOtp,
  me: memberMe,
  resubmit: memberResubmit,
  docs: memberDocs,
  availability: memberAvailability,
  bookings: memberBookings,
  "booking-files": memberBookingFiles,
  "applicant-request-otp": applicantRequestOtp,
  "applicant-verify-otp": applicantVerifyOtp,
  "applicant-me": applicantMe,
  profile: memberProfile,
};

export default function handler(req, res) {
  const fn = ROUTES[req.query?.action];
  if (!fn) return json(res, 404, { error: "not_found" });
  return fn(req, res);
}
