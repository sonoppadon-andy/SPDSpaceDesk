// POST /api/member/resubmit  { companyName, address, phone, taxId, docChecklist }
// Only while the application is "needs_fix". Sends it back to marketing.
import { memberFromRequest, audit } from "../member-auth.js";
import { json, requirePost } from "../http.js";
import { recordMemberStatus } from "../member-history.js";

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const ctx = await memberFromRequest(req, res, ["needs_fix"]);
  if (!ctx) return;
  const { db, member } = ctx;

  const f = {
    company_name: String(req.body?.companyName || "").trim().slice(0, 200),
    address: String(req.body?.address || "").trim().slice(0, 500),
    phone: String(req.body?.phone || "").replace(/[\s-]/g, ""),
    tax_id: String(req.body?.taxId || "").replace(/\s/g, ""),
    doc_checklist: req.body?.docChecklist && typeof req.body.docChecklist === "object" ? req.body.docChecklist : {},
  };
  if (!f.company_name) return json(res, 400, { error: "company_name_required" });
  if (!f.address) return json(res, 400, { error: "address_required" });
  if (!/^0[0-9]{8,9}$/.test(f.phone)) return json(res, 400, { error: "phone_invalid" });
  if (!/^[0-9]{13}$/.test(f.tax_id)) return json(res, 400, { error: "tax_id_invalid" });

  const { error } = await db.from("members")
    .update({ ...f, status: "pending_marketing", review_note: null })
    .eq("id", member.id)
    .eq("status", "needs_fix");
  if (error) return json(res, 500, { error: "server_error" });

  await recordMemberStatus(db, { memberId: member.id, from: "needs_fix", to: "pending_marketing", action: "resubmit", actorUser: ctx.user?.id ?? null });
  await audit(db, ctx.user?.id ?? null, "member_resubmit", "members", member.id, { status: "needs_fix" }, { status: "pending_marketing" });
  return json(res, 200, { ok: true, status: "pending_marketing" });
}
