// Bulk-import area layouts from a folder whose file names are area ids.
//
//   node scripts/import-layouts.mjs --dir ./layouts --as admin@singhaestate.co.th [--reason "..."] [--dry-run]
//
// File names:  <area id>.<png|jpg|jpeg|pdf>          e.g. amphitheatre.png
//              <id>+<id>.<ext>  (one file, several areas) e.g. sqa-a+sqa-b.png
// Files starting with "_" (such as _mapping.csv) are ignored.
//
// Nothing goes live here. Each file is uploaded to the private "layouts" bucket and one
// pending "layout_upload" change request is created per area, requested by the admin given
// in --as. Manager Admin approves them in the staff page as usual (no self-approval).
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment (server-only; never commit).
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".pdf": "application/pdf" };
const MAX_BYTES = 20 * 1024 * 1024;           // same limit as /api/admin/files
const ID = /^[a-z0-9-]+$/;

function args() {
  const a = process.argv.slice(2), o = { dryRun: false, reason: "นำเข้าผังพื้นที่ตามชื่อไฟล์ (bulk import)" };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--dir") o.dir = a[++i];
    else if (a[i] === "--as") o.as = String(a[++i] || "").toLowerCase();
    else if (a[i] === "--reason") o.reason = a[++i];
    else if (a[i] === "--dry-run") o.dryRun = true;
  }
  if (!o.dir || !o.as) {
    console.error("usage: node scripts/import-layouts.mjs --dir <folder> --as <admin e-mail> [--reason <text>] [--dry-run]");
    process.exit(2);
  }
  return o;
}

const safeName = (n) => n.replace(/[^A-Za-z0-9._+-]/g, "_").slice(0, 120);

async function main() {
  const o = args();
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first."); process.exit(2); }
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data: admin } = await db.from("staff_roles").select("user_id, email, role, active").eq("email", o.as).maybeSingle();
  if (!admin || !admin.active || admin.role !== "admin" || !admin.user_id) {
    console.error(`${o.as} is not an active admin who has signed in at least once.`); process.exit(1);
  }

  const { data: areaRows, error: areaErr } = await db.from("areas").select("id, name");
  if (areaErr) { console.error("Cannot read areas:", areaErr.message); process.exit(1); }
  const areas = new Map(areaRows.map((a) => [a.id, a.name]));
  const { data: current } = await db.from("area_layouts").select("*");
  const currentBy = new Map((current || []).map((l) => [l.area_id, l]));
  const { data: pending } = await db.from("change_requests").select("payload").eq("kind", "layout_upload").eq("status", "pending");
  const pendingAreas = new Set((pending || []).map((r) => r.payload?.area_id));

  const plan = [], problems = [];
  for (const file of fs.readdirSync(o.dir).sort()) {
    if (file.startsWith("_") || file.startsWith(".")) continue;
    const ext = path.extname(file).toLowerCase();
    const mime = MIME[ext];
    if (!mime) { problems.push(`${file}: skipped (only PNG, JPG, PDF)`); continue; }
    const size = fs.statSync(path.join(o.dir, file)).size;
    if (size > MAX_BYTES) { problems.push(`${file}: skipped (${(size / 1048576).toFixed(1)} MB, limit 20 MB)`); continue; }
    const ids = path.basename(file, ext).split("+");
    const unknown = ids.filter((id) => !ID.test(id) || !areas.has(id));
    if (unknown.length) { problems.push(`${file}: skipped (unknown area id: ${unknown.join(", ")})`); continue; }
    for (const id of ids) {
      if (pendingAreas.has(id)) { problems.push(`${file}: ${id} skipped (a layout request for this area is already pending)`); continue; }
      plan.push({ file, ids, id, mime, size });
    }
  }

  const files = [...new Set(plan.map((p) => p.file))];
  console.log(`${files.length} file(s) → ${plan.length} area request(s)${o.dryRun ? " (dry run, nothing written)" : ""}`);
  for (const p of plan) console.log(`  ${p.id.padEnd(20)} ← ${p.file}${currentBy.has(p.id) ? "  (replaces current layout)" : ""}`);
  for (const m of problems) console.log("  ! " + m);
  if (o.dryRun || !plan.length) return;

  const uploaded = new Map();
  let created = 0;
  for (const p of plan) {
    if (!uploaded.has(p.file)) {
      const storagePath = `layout/${Date.now()}-${safeName(p.file)}`;
      const body = fs.readFileSync(path.join(o.dir, p.file));
      const { error } = await db.storage.from("layouts").upload(storagePath, body, { contentType: p.mime, upsert: false });
      if (error) { console.log(`  ! ${p.file}: upload failed (${error.message})`); uploaded.set(p.file, null); continue; }
      uploaded.set(p.file, storagePath);
    }
    const storagePath = uploaded.get(p.file);
    if (!storagePath) continue;
    const payload = { area_id: p.id, path: storagePath, filename: safeName(p.file), mime: p.mime };
    const { data, error } = await db.from("change_requests").insert({
      requested_by: admin.user_id, requester_email: admin.email, requester_role: admin.role,
      kind: "layout_upload", payload, old_data: currentBy.get(p.id) ?? null,
      reason: p.ids.length > 1 ? `${o.reason} · ใช้ไฟล์ร่วมกับ ${p.ids.filter((x) => x !== p.id).join(", ")}` : o.reason,
      status: "pending",
    }).select("id").single();
    if (error) { console.log(`  ! ${p.id}: request not created (${error.message})`); continue; }
    await db.from("audit_log").insert({ actor_user: admin.user_id, action: "change_request_create", entity: "change_requests",
      entity_id: String(data.id), before_data: null, after_data: { kind: "layout_upload", via: "import-layouts" } });
    created++;
  }
  console.log(`Done: ${created} pending request(s). Manager Admin approves them under "คำขอจากแอดมิน".`);
}

main().catch((e) => { console.error(e); process.exit(1); });
