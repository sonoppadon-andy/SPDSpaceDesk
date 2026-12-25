// Marketing's document supporting a price below the price list (booking_files.purpose = "price_approval").
//  POST /api/marketing/booking-files { op:"upload-url", groupCode, filename, mime, size } → signed upload URL
//  POST /api/marketing/booking-files { op:"confirm", groupCode, path, filename, mime, size } → record the file
//  POST /api/marketing/booking-files { op:"delete", id }                                   → remove it
// Only while some area of the request is waiting for marketing. Reviewers and executives can open the file.
import { adminClient } from "../supabase.js";
import { requireStaff, audit } from "../staff.js";
import { json, requirePost } from "../http.js";
import { BOOKING_BUCKET } from "../booking-files.js";

const MIMES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_BYTES = 10 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeName = (n) => String(n || "file").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "file";

async function waitingBooking(db, groupCode) {
  if (!/^[A-Z0-9-]{4,40}$/.test(groupCode)) return null;
  const { data } = await db.from("bookings").select("id, member_id").eq("group_code", groupCode).eq("status", "pending_marketing").limit(1).maybeSingle();
  return data || null;
}

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = await requireStaff(req, res, ["marketing"]);
  if (!auth) return;
  const db = adminClient();
  const op = String(req.body?.op || "");

  if (op === "delete") {
    const id = String(req.body?.id || "");
    if (!UUID.test(id)) return json(res, 400, { error: "invalid_input" });
    const { data: f } = await db.from("booking_files").select("id, group_code, path, filename").eq("id", id).eq("purpose", "price_approval").maybeSingle();
    if (!f) return json(res, 404, { error: "not_found" });
    if (!(await waitingBooking(db, f.group_code))) return json(res, 409, { error: "not_editable" });
    const { error } = await db.from("booking_files").delete().eq("id", f.id);
    if (error) return json(res, 500, { error: "server_error" });
    await db.storage.from(BOOKING_BUCKET).remove([f.path]);
    await audit(db, auth.user.id, "price_file_delete", "booking_files", f.id, { group: f.group_code, filename: f.filename }, null);
    return json(res, 200, { ok: true });
  }

  const groupCode = String(req.body?.groupCode || "").toUpperCase();
  const mime = String(req.body?.mime || "");
  const size = Number(req.body?.size || 0);
  const filename = safeName(req.body?.filename);
  if (!MIMES.includes(mime)) return json(res, 400, { error: "file_type_not_allowed" });
  if (!(size > 0 && size <= MAX_BYTES)) return json(res, 400, { error: "file_too_large" });
  const b = await waitingBooking(db, groupCode);
  if (!b) return json(res, 409, { error: "not_editable" });

  if (op === "upload-url") {
    const rand = Math.random().toString(36).slice(2, 8);
    const path = `price/${groupCode}/${Date.now()}-${rand}-${filename}`;
    const { data, error } = await db.storage.from(BOOKING_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return json(res, 500, { error: "server_error" });
    return json(res, 200, { path: data.path, token: data.token });
  }

  if (op === "confirm") {
    const path = String(req.body?.path || "");
    if (!path.startsWith("price/" + groupCode + "/")) return json(res, 400, { error: "path_invalid" });
    const { data, error } = await db.from("booking_files")
      .insert({ group_code: groupCode, member_id: b.member_id, path, filename, mime, size_bytes: size, purpose: "price_approval",
        uploaded_by_name: auth.staff.display_name || auth.staff.email })
      .select("id").single();
    if (error) return json(res, 500, { error: "server_error" });
    await audit(db, auth.user.id, "price_file_upload", "booking_files", data.id, null, { group: groupCode, filename });
    return json(res, 201, { ok: true, id: data.id });
  }

  return json(res, 400, { error: "op_invalid" });
}
