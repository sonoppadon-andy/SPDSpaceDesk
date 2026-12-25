// Staff: sign-in check, admin requests, manager decisions, marketing member review
import staffMe from "../lib/handlers/staff-me.js";
import adminChanges from "../lib/handlers/admin-changes.js";
import adminCancel from "../lib/handlers/admin-cancel.js";
import managerList from "../lib/handlers/manager-list.js";
import managerDecide from "../lib/handlers/manager-decide.js";
import marketingMembers from "../lib/handlers/marketing-members.js";
import marketingReview from "../lib/handlers/marketing-review.js";
import marketingBookings from "../lib/handlers/marketing-bookings.js";
import marketingBookingDecide from "../lib/handlers/marketing-booking-decide.js";
import marketingDashboard from "../lib/handlers/marketing-dashboard.js";
import adminFiles from "../lib/handlers/admin-files.js";
import adminCatalog from "../lib/handlers/admin-catalog.js";
import marketingMemberHistory from "../lib/handlers/marketing-member-history.js";
import reviewerBookings from "../lib/handlers/reviewer-bookings.js";
import reviewerBookingDecide from "../lib/handlers/reviewer-booking-decide.js";
import reviewerDashboard from "../lib/handlers/reviewer-dashboard.js";
import executiveBookings from "../lib/handlers/executive-bookings.js";
import executiveBookingDecide from "../lib/handlers/executive-booking-decide.js";
import executiveReport from "../lib/handlers/executive-report.js";
import executiveDashboard from "../lib/handlers/executive-dashboard.js";
import marketingGroupDecide from "../lib/handlers/marketing-group-decide.js";
import marketingBookingFiles from "../lib/handlers/marketing-booking-files.js";
import staffReport from "../lib/handlers/staff-report.js";
import { json } from "../lib/http.js";

const ROUTES = {
  "me": staffMe,
  "admin-changes": adminChanges,
  "admin-cancel": adminCancel,
  "manager-list": managerList,
  "manager-decide": managerDecide,
  "marketing-members": marketingMembers,
  "marketing-review": marketingReview,
  "marketing-bookings": marketingBookings,
  "marketing-booking-decide": marketingBookingDecide,
  "marketing-dashboard": marketingDashboard,
  "admin-files": adminFiles,
  "admin-catalog": adminCatalog,
  "marketing-member-history": marketingMemberHistory,
  "reviewer-bookings": reviewerBookings,
  "reviewer-booking-decide": reviewerBookingDecide,
  "reviewer-dashboard": reviewerDashboard,
  "executive-bookings": executiveBookings,
  "executive-booking-decide": executiveBookingDecide,
  "executive-report": executiveReport,
  "executive-dashboard": executiveDashboard,
  "marketing-group-decide": marketingGroupDecide,
  "marketing-booking-files": marketingBookingFiles,
  "staff-report": staffReport,
};

export default function handler(req, res) {
  const fn = ROUTES[req.query?.action];
  if (!fn) return json(res, 404, { error: "not_found" });
  return fn(req, res);
}
