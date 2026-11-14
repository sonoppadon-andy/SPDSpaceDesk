// Company e-mail domains allowed for staff accounts (matches staff_roles constraint, migration 0006).
export const STAFF_DOMAINS = ["@singhaestate.co.th", "@sproperty.co.th"];

export function isStaffEmail(email) {
  const e = String(email || "").toLowerCase();
  return STAFF_DOMAINS.some((d) => e.endsWith(d));
}
