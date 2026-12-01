// GET /api/applicant/me (Authorization: Applicant <token>) → the application being reviewed
import { memberFromRequest } from "../member-auth.js";
import { json } from "../http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const ctx = await memberFromRequest(req, res, null);
  if (!ctx) return;
  const m = ctx.member;
  return json(res, 200, { member: {
    ref_code: m.ref_code, company_name: m.company_name, address: m.address, phone: m.phone,
    email: m.email, tax_id: m.tax_id, status: m.status, doc_checklist: m.doc_checklist, review_note: m.review_note, created_at: m.created_at,
  } });
}
