// GET /api/marketing/members → applications waiting for review, with their documents
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";

const LINK_SECONDS = 300;

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();

  const { data, error } = await db
    .from("members")
    .select("id, ref_code, company_name, address, phone, email, tax_id, status, doc_checklist, review_note, created_at")
    .in("status", ["pending_marketing", "needs_fix"])
    .order("created_at", { ascending: false });
  if (error) return json(res, 500, { error: "server_error" });

  const ids = (data || []).map((m) => m.id);
  const docsByMember = {};
  if (ids.length) {
    const { data: docs } = await db
      .from("member_documents")
      .select("id, member_id, kind, path, filename, mime, size_bytes, created_at")
      .in("member_id", ids)
      .order("created_at", { ascending: false });
    for (const d of docs || []) {
      const { data: link } = await db.storage.from("member-docs").createSignedUrl(d.path, LINK_SECONDS);
      (docsByMember[d.member_id] ||= []).push({ ...d, url: link?.signedUrl || null });
    }
  }

  // "resubmitted": the latest status change was the applicant sending it back after a return
  const lastAction = {};
  if (ids.length) {
    const { data: hist } = await db.from("member_status_history").select("member_id, action, created_at")
      .in("member_id", ids).order("created_at", { ascending: true });
    for (const h of hist || []) lastAction[h.member_id] = h;
  }

  // mask tax id: only the last 4 digits leave the server
  const rows = (data || []).map((m) => ({
    ...m,
    tax_id: "XXXXXXXXX" + String(m.tax_id).slice(-4),
    documents: docsByMember[m.id] || [],
    resubmitted: lastAction[m.id]?.action === "resubmit",
    last_change_at: lastAction[m.id]?.created_at || m.created_at,
  }));
  return json(res, 200, { members: rows });
}
