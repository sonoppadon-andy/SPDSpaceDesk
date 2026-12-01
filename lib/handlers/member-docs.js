// Member documents (private Storage bucket "member-docs").
// A member may keep several files of each kind.
//  GET  /api/member/docs                                              → list with short-lived download links
//  POST /api/member/docs { op:"upload-url", kind, filename, mime, size } → signed upload URL
//  POST /api/member/docs { op:"confirm", path, kind, filename, mime, size } → record the file
//  POST /api/member/docs { op:"delete", id }                           → remove a file attached by mistake
// Files can be removed only while the application is still under review (pending_marketing / needs_fix),
// and the last bank account copy cannot be removed (upload the correct one first).
import { memberFromRequest, audit } from "../member-auth.js";
import { json } from "../http.js";

const KINDS = ["bank_copy", "contract_doc"];
const MIMES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_BYTES = 10 * 1024 * 1024;
const BUCKET = "member-docs";
const LINK_SECONDS = 300;
const EDITABLE = ["pending_marketing", "needs_fix"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const safeName = (n) => String(n || "file").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "file";

async function listWithLinks(db, memberId) {
  const { data: rows } = await db
    .from("member_documents")
    .select("id, kind, path, filename, mime, size_bytes, created_at")
    .eq("member_id", memberId)
    .order("created_at", { ascending: false });
  const out = [];
  for (const r of rows || []) {
    const { data: link } = await db.storage.from(BUCKET).createSignedUrl(r.path, LINK_SECONDS);
    out.push({ ...r, url: link?.signedUrl || null });
  }
  return out;
}

async function removeDoc(db, member, user, id, res) {
  if (!EDITABLE.includes(member.status)) return json(res, 409, { error: "docs_locked" });
  if (!UUID.test(id)) return json(res, 400, { error: "invalid_input" });

  const { data: doc } = await db.from("member_documents")
    .select("id, kind, path, filename")
    .eq("id", id).eq("member_id", member.id)
    .maybeSingle();
  if (!doc) return json(res, 404, { error: "not_found" });

  if (doc.kind === "bank_copy") {
    const { count } = await db.from("member_documents")
      .select("id", { count: "exact", head: true })
      .eq("member_id", member.id).eq("kind", "bank_copy");
    if ((count || 0) <= 1) return json(res, 409, { error: "last_bank_copy" });
  }

  const { error } = await db.from("member_documents").delete().eq("id", doc.id).eq("member_id", member.id);
  if (error) return json(res, 500, { error: "server_error" });
  // the record is gone first, so a failed Storage delete only leaves an unreachable object behind
  await db.storage.from(BUCKET).remove([doc.path]);
  await audit(db, user?.id ?? null, "member_doc_delete", "member_documents", doc.id, { kind: doc.kind, filename: doc.filename }, null);
  return json(res, 200, { ok: true });
}

export default async function handler(req, res) {
  const ctx = await memberFromRequest(req, res, ["pending_marketing", "needs_fix", "approved"]);
  if (!ctx) return;
  const { db, member, user } = ctx;

  if (req.method === "GET") {
    return json(res, 200, { documents: await listWithLinks(db, member.id), canDelete: EDITABLE.includes(member.status) });
  }
  if (req.method !== "POST") return json(res, 405, { error: "method_not_allowed" });

  const op = String(req.body?.op || "");
  if (op === "delete") return removeDoc(db, member, user, String(req.body?.id || ""), res);

  const kind = String(req.body?.kind || "");
  const mime = String(req.body?.mime || "");
  const size = Number(req.body?.size || 0);
  const filename = safeName(req.body?.filename);
  if (!KINDS.includes(kind)) return json(res, 400, { error: "kind_invalid" });
  if (!MIMES.includes(mime)) return json(res, 400, { error: "file_type_not_allowed" });
  if (!(size > 0 && size <= MAX_BYTES)) return json(res, 400, { error: "file_too_large" });

  if (op === "upload-url") {
    const rand = Math.random().toString(36).slice(2, 8);
    const path = `${member.id}/${kind}/${Date.now()}-${rand}-${filename}`;
    const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return json(res, 500, { error: "server_error" });
    return json(res, 200, { path: data.path, token: data.token });
  }

  if (op === "confirm") {
    const path = String(req.body?.path || "");
    if (!path.startsWith(member.id + "/" + kind + "/")) return json(res, 400, { error: "path_invalid" });
    const { data, error } = await db.from("member_documents")
      .insert({ member_id: member.id, kind, path, filename, mime, size_bytes: size })
      .select("id")
      .single();
    if (error) return json(res, 500, { error: "server_error" });
    await audit(db, user?.id ?? null, "member_doc_upload", "member_documents", data.id, null, { kind, filename });
    return json(res, 201, { ok: true, id: data.id });
  }

  return json(res, 400, { error: "op_invalid" });
}
