// POST /api/admin/files { op:"upload-url", target:"layout"|"reference", filename, mime, size }
// Returns a signed upload URL in the private bucket. The file is attached later by a change request.
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json, requirePost } from "../http.js";

const TARGETS = {
  layout: { bucket: "layouts", prefix: "layout", mimes: ["application/pdf", "image/jpeg", "image/png"] },
  reference: {
    bucket: "reference-docs", prefix: "ref",
    mimes: ["application/pdf", "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "image/jpeg", "image/png"],
  },
};
const MAX = 20 * 1024 * 1024;
const safeName = (n) => String(n || "file").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "file";

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["admin"]);
  if (!auth) return;
  if (req.body?.op !== "upload-url") return json(res, 400, { error: "op_invalid" });

  const t = TARGETS[String(req.body?.target || "")];
  if (!t) return json(res, 400, { error: "target_invalid" });
  const mime = String(req.body?.mime || "");
  const size = Number(req.body?.size || 0);
  if (!t.mimes.includes(mime)) return json(res, 400, { error: "file_type_not_allowed" });
  if (!(size > 0 && size <= MAX)) return json(res, 400, { error: "file_too_large" });

  const filename = safeName(req.body?.filename);
  const path = `${t.prefix}/${Date.now()}-${filename}`;
  const { data, error } = await adminClient().storage.from(t.bucket).createSignedUploadUrl(path);
  if (error || !data) return json(res, 500, { error: "server_error" });
  return json(res, 200, { path: data.path, token: data.token, filename, mime });
}
