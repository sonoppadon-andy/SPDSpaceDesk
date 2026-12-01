// POST /api/member/register
// Creates a pending member from the public sign-up form. Marketing reviews it next.
// No login is created here; the member signs in with e-mail + OTP after approval.
// The response carries a 30-minute applicant token so the form can upload the
// attached files right away through /api/applicant/docs (same token as the status page).
import crypto from "node:crypto";
import { adminClient } from "../supabase.js";
import { verifyTurnstile } from "../turnstile.js";
import { sendMail } from "../mail.js";
import { json, requirePost } from "../http.js";
import { recordMemberStatus } from "../member-history.js";
import { getMaintenance } from "../maintenance.js";
import { cleanChecklist } from "../doc-checklist.js";
import { signApplicant } from "../applicant-token.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

function makeRef() {
  let s = "SPD-";
  for (let i = 0; i < 6; i++) s += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
  return s;
}

function validate(b) {
  const f = {
    company_name: String(b.companyName || "").trim(),
    address: String(b.address || "").trim(),
    phone: String(b.phone || "").replace(/[\s-]/g, ""),
    email: String(b.email || "").trim().toLowerCase(),
    tax_id: String(b.taxId || "").replace(/\s/g, ""),
    doc_checklist: cleanChecklist(b.docChecklist),
  };
  if (!f.company_name) return { error: "company_name_required" };
  if (!f.address) return { error: "address_required" };
  if (!/^0[0-9]{8,9}$/.test(f.phone)) return { error: "phone_invalid" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return { error: "email_invalid" };
  if (!/^[0-9]{13}$/.test(f.tax_id)) return { error: "tax_id_invalid" };
  return { data: f };
}

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  if ((await getMaintenance()).enabled) return json(res, 503, { error: "maintenance" });

  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim();
  if (!(await verifyTurnstile(String(req.body?.turnstileToken || ""), ip))) {
    return json(res, 400, { error: "captcha_failed" });
  }

  const v = validate(req.body || {});
  if (v.error) return json(res, 400, { error: v.error });
  const f = v.data;

  const db = adminClient();

  // Do not create a second open application for the same e-mail.
  const { data: existing } = await db
    .from("members")
    .select("ref_code, status")
    .eq("email", f.email)
    .in("status", ["pending_marketing", "needs_fix", "approved"])
    .limit(1)
    .maybeSingle();
  if (existing) {
    return json(res, 409, { error: "already_registered", refCode: existing.ref_code });
  }

  const refCode = makeRef();
  const { error } = await db.from("members").insert({ ...f, ref_code: refCode });
  if (error) return json(res, 500, { error: "server_error" });
  const { data: created } = await db.from("members").select("id").eq("ref_code", refCode).maybeSingle();
  if (created) await recordMemberStatus(db, { memberId: created.id, from: null, to: "pending_marketing", action: "submit" });

  await sendMail({
    to: f.email,
    subject: "SPD Space Desk — ได้รับใบสมัครสมาชิกแล้ว / Application received",
    text:
      `ได้รับใบสมัครสมาชิกของ ${f.company_name} แล้ว\n` +
      `รหัสอ้างอิง: ${refCode}\n` +
      `ฝ่ายการตลาดจะตรวจเอกสารและแจ้งผลทางอีเมลนี้\n\n` +
      `Your application has been received. Reference code: ${refCode}.`,
  });

  return json(res, 201, { ok: true, refCode, applicantToken: created ? signApplicant(created.id) : null });
}
