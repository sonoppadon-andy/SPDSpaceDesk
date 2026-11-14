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
};

export default function handler(req, res) {
  const fn = ROUTES[req.query?.action];
  if (!fn) return json(res, 404, { error: "not_found" });
  return fn(req, res);
}
