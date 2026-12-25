// Event files on a booking request (Authorization: Bearer <member session>).
//  POST /api/member/booking-files { op:"upload-url", groupCode, filename, mime, size } → signed upload URL
//  POST /api/member/booking-files { op:"confirm", groupCode, path, filename, mime, size } → record the file
//  POST /api/member/booking-files { op:"delete", id }                                   → remove a file
// Files can be added or removed only while some booking in the group is still with marketing
// (pending_marketing) or was returned to the member (returned).
import { memberFromRequest, audit } from "../member-auth.js";
import { json, requirePost } from "../http.js";
import { BOOKING_BUCKET } from "../booking-files.js";

const MIMES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_BYTES = 10 * 1024 * 1024;
const EDITABLE = ["pending_marketing", "returned"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeName = (n) => String(n || "file").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "file";

async function groupEditable(db, memberId, groupCode) {
  if (!/^[A-Z0-9-]{4,40}$/.test(groupCode)) return false;
  const { count } = await db.from("bookings").select("id", { count: "exact", head: true })
    .eq("member_id", memberId).eq("group_code", groupCode).in("status", EDITABLE);
  return (count || 0) > 0;
}

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const ctx = await memberFromRequest(req, res, ["approved"]);
  if (!ctx) return;
  const { db, member, user } = ctx;
  const op = String(req.body?.op || "");

  if (op === "delete") {
    const id = String(req.body?.id || "");
    if (!UUID.test(id)) return json(res, 400, { error: "invalid_input" });
    const { data: f } = await db.from("booking_files").select("id, group_code, path, filename").eq("id", id).eq("member_id", member.id).eq("purpose", "layout").maybeSingle();
    if (!f) return json(res, 404, { error: "not_found" });
    if (!(await groupEditable(db, member.id, f.group_code))) return json(res, 409, { error: "not_editable" });
    const { error } = await db.from("booking_files").delete().eq("id", f.id).eq("member_id", member.id);
    if (error) return json(res, 500, { error: "server_error" });
    await db.storage.from(BOOKING_BUCKET).remove([f.path]);
    await audit(db, user?.id ?? null, "booking_file_delete", "booking_files", f.id, { group: f.group_code, filename: f.filename }, null);
    return json(res, 200, { ok: true });
  }

  const groupCode = String(req.body?.groupCode || "").toUpperCase();
  const mime = String(req.body?.mime || "");
  const size = Number(req.body?.size || 0);
  const filename = safeName(req.body?.filename);
  if (!MIMES.includes(mime)) return json(res, 400, { error: "file_type_not_allowed" });
  if (!(size > 0 && size <= MAX_BYTES)) return json(res, 400, { error: "file_too_large" });
  if (!(await groupEditable(db, member.id, groupCode))) return json(res, 409, { error: "not_editable" });

  if (op === "upload-url") {
    const rand = Math.random().toString(36).slice(2, 8);
    const path = `${member.id}/${groupCode}/${Date.now()}-${rand}-${filename}`;
    const { data, error } = await db.storage.from(BOOKING_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return json(res, 500, { error: "server_error" });
    return json(res, 200, { path: data.path, token: data.token });
  }

  if (op === "confirm") {
    const path = String(req.body?.path || "");
    if (!path.startsWith(member.id + "/" + groupCode + "/")) return json(res, 400, { error: "path_invalid" });
    const { data, error } = await db.from("booking_files")
      .insert({ group_code: groupCode, member_id: member.id, path, filename, mime, size_bytes: size, purpose: "layout" })
      .select("id").single();
    if (error) return json(res, 500, { error: "server_error" });
    await audit(db, user?.id ?? null, "booking_file_upload", "booking_files", data.id, null, { group: groupCode, filename });
    return json(res, 201, { ok: true, id: data.id });
  }

  return json(res, 400, { error: "op_invalid" });
}
