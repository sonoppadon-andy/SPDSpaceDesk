// Change-request kinds. Each kind defines:
//  validate(payload) → { data } | { error }
//  snapshot(db, data) → current value (stored as old_data, compared on approval)
//  apply(db, data)    → performs the change; only called after manager approval
import { getMaintenance } from "./maintenance.js";
import { isStaffEmail } from "./domains.js";
import { ensureStaffAuthUser } from "./auth-users.js";

const STAFF_ROLES = ["marketing", "reviewer", "executive", "admin"]; // manager_admin is never created by request
const LAYOUT_MIMES = ["application/pdf", "image/jpeg", "image/png"];
const REF_MIMES = ["application/pdf", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/jpeg", "image/png"];
const str = (v, max) => String(v ?? "").trim().slice(0, max);
const num = (v) => (v === "" || v === null || v === undefined ? NaN : Number(v));
const nonNeg = (v) => Number.isFinite(v) && v >= 0;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Deterministic JSON so two snapshots can be compared
export function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}
export function same(a, b) { return stable(a ?? null) === stable(b ?? null); }

async function staffByEmail(db, email) {
  const { data } = await db.from("staff_roles").select("email, role, display_name, active").eq("email", email).maybeSingle();
  return data ?? null;
}

export const KINDS = {
  maintenance: {
    validate(p) {
      const enabled = p?.enabled === true;
      const message = str(p?.message, 300);
      if (enabled && !message) return { error: "message_required" };
      return { data: { enabled, message } };
    },
    async snapshot(db) { return await getMaintenance(db); },
    async apply(db, p) {
      const { error } = await db.from("system_settings").upsert({ key: "maintenance", value: p }, { onConflict: "key" });
      if (error) throw new Error(error.message);
    },
  },

  staff_create: {
    validate(p) {
      const email = str(p?.email, 120).toLowerCase();
      const role = String(p?.role || "");
      const display_name = str(p?.display_name, 120);
      if (!isStaffEmail(email)) return { error: "email_domain_not_allowed" };
      if (!STAFF_ROLES.includes(role)) return { error: "role_invalid" };
      if (!display_name) return { error: "display_name_required" };
      return { data: { email, role, display_name } };
    },
    async snapshot(db, p) { return await staffByEmail(db, p.email); },
    async apply(db, p) {
      const { data: row, error } = await db.from("staff_roles")
        .insert({ email: p.email, role: p.role, display_name: p.display_name, active: true })
        .select("id").single();
      if (error) throw new Error(error.message);
      // create the sign-in user now, so the first Microsoft sign-in does not need sign-up
      const user = await ensureStaffAuthUser(db, p.email);
      const { error: e2 } = await db.from("staff_roles").update({ user_id: user.id }).eq("id", row.id);
      if (e2) throw new Error(e2.message);
    },
  },

  staff_update: {
    validate(p) {
      const email = str(p?.email, 120).toLowerCase();
      if (!isStaffEmail(email)) return { error: "email_domain_not_allowed" };
      const data = { email };
      if (p?.role !== undefined) {
        if (!STAFF_ROLES.includes(String(p.role))) return { error: "role_invalid" };
        data.role = String(p.role);
      }
      if (p?.display_name !== undefined) {
        const dn = str(p.display_name, 120);
        if (!dn) return { error: "display_name_required" };
        data.display_name = dn;
      }
      return { data };
    },
    async snapshot(db, p) { return await staffByEmail(db, p.email); },
    async apply(db, p) {
      const row = await staffByEmail(db, p.email);
      if (!row) throw new Error("not_found");
      if (row.role === "manager_admin") throw new Error("manager_admin_protected");
      const patch = {};
      if (p.role !== undefined) patch.role = p.role;
      if (p.display_name !== undefined) patch.display_name = p.display_name;
      const { error } = await db.from("staff_roles").update(patch).eq("email", p.email);
      if (error) throw new Error(error.message);
    },
  },

  user_suspend: {
    validate(p) {
      const email = str(p?.email, 120).toLowerCase();
      const target = String(p?.target || "");
      if (!email.includes("@")) return { error: "email_invalid" };
      if (!["staff", "member"].includes(target)) return { error: "target_invalid" };
      return { data: { email, target } };
    },
    async snapshot(db, p) {
      if (p.target === "staff") return await staffByEmail(db, p.email);
      const { data } = await db.from("members").select("email, status").eq("email", p.email).maybeSingle();
      return data ?? null;
    },
    async apply(db, p) {
      if (p.target === "staff") {
        const row = await staffByEmail(db, p.email);
        if (!row) throw new Error("not_found");
        if (row.role === "manager_admin") throw new Error("manager_admin_protected");
        const { error } = await db.from("staff_roles").update({ active: false }).eq("email", p.email);
        if (error) throw new Error(error.message);
      } else {
        const { data, error } = await db.from("members").update({ status: "suspended" }).eq("email", p.email).select("id");
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error("not_found");
      }
    },
  },

  user_restore: {
    validate(p) {
      const email = str(p?.email, 120).toLowerCase();
      const target = String(p?.target || "");
      if (!email.includes("@")) return { error: "email_invalid" };
      if (!["staff", "member"].includes(target)) return { error: "target_invalid" };
      return { data: { email, target } };
    },
    async snapshot(db, p) {
      if (p.target === "staff") return await staffByEmail(db, p.email);
      const { data } = await db.from("members").select("email, status, user_id").eq("email", p.email).maybeSingle();
      return data ?? null;
    },
    async apply(db, p) {
      if (p.target === "staff") {
        const { error } = await db.from("staff_roles").update({ active: true }).eq("email", p.email);
        if (error) throw new Error(error.message);
      } else {
        const { data: m } = await db.from("members").select("id, user_id").eq("email", p.email).maybeSingle();
        if (!m) throw new Error("not_found");
        const status = m.user_id ? "approved" : "pending_marketing";
        const { error } = await db.from("members").update({ status }).eq("id", m.id);
        if (error) throw new Error(error.message);
      }
    },
  },

  price_list_publish: {
    validate(p) {
      const year = Number(p?.year);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) return { error: "year_invalid" };
      if (!Array.isArray(p?.items) || !p.items.length) return { error: "items_required" };
      const items = [];
      for (const it of p.items) {
        const row = {
          area_id: str(it.area_id, 60),
          day_rate: num(it.day_rate), half_day_rate: num(it.half_day_rate ?? 0),
          week_rate: num(it.week_rate), month_rate: num(it.month_rate ?? 0),
          day_deposit: num(it.day_deposit), week_deposit: num(it.week_deposit),
        };
        if (!row.area_id) return { error: "area_required" };
        if (!/^[a-z0-9-]{2,60}$/.test(row.area_id)) return { error: "area_id_invalid" };
        if (it.area && typeof it.area === "object") {
          const area = { name: str(it.area.name, 200), floor: str(it.area.floor, 10), sqm: num(it.area.sqm ?? 0), category: String(it.area.category || ""), active: it.area.active !== false };
          if (!area.name) return { error: "area_name_required" };
          if (!["primary", "secondary", "minor", "vending", "production"].includes(area.category)) return { error: "category_invalid" };
          if (!nonNeg(area.sqm)) return { error: "sqm_invalid" };
          row.area = area;
        }
        for (const k of ["day_rate", "half_day_rate", "week_rate", "month_rate", "day_deposit", "week_deposit"]) {
          if (!nonNeg(row[k])) return { error: "price_invalid" };
        }
        items.push(row);
      }
      return { data: { year, items } };
    },
    async snapshot(db, p) {
      const { data } = await db.from("price_list_items").select("area_id, day_rate, half_day_rate, week_rate, month_rate, day_deposit, week_deposit").eq("year", p.year).order("area_id");
      return data?.length ? data : null;
    },
    async apply(db, p) {
      const { error: e1 } = await db.from("price_lists").upsert({ year: p.year, status: "published", published_at: new Date().toISOString() }, { onConflict: "year" });
      if (e1) throw new Error(e1.message);
      const areaRows = p.items.filter((it) => it.area).map((it) => ({ id: it.area_id, ...it.area }));
      if (areaRows.length) {
        const { error: e0 } = await db.from("areas").upsert(areaRows, { onConflict: "id" });
        if (e0) throw new Error(e0.message);
      }
      const rows = p.items.map(({ area, ...it }) => ({ year: p.year, ...it }));
      const { error: e2 } = await db.from("price_list_items").upsert(rows, { onConflict: "year,area_id" });
      if (e2) throw new Error(e2.message);
    },
  },

  revenue_code: {
    validate(p) {
      const key = str(p?.key, 30);
      const code = str(p?.code, 20).toUpperCase();
      const name = str(p?.name, 200);
      const pc = str(p?.pc, 30);
      if (!key || !code || !name || !pc) return { error: "revenue_fields_required" };
      return { data: { key, code, name, pc, description: str(p?.description, 200) } };
    },
    async snapshot(db, p) {
      const { data } = await db.from("revenue_codes").select("*").eq("key", p.key).maybeSingle();
      return data ?? null;
    },
    async apply(db, p) {
      const { error } = await db.from("revenue_codes").upsert({ ...p, updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (error) throw new Error(error.message);
    },
  },

  discount: {
    validate(p) {
      const name = str(p?.name, 120);
      const type = String(p?.type || "");
      const value = num(p?.value);
      const scope = String(p?.scope || "all");
      const category = str(p?.category, 20);
      if (!name) return { error: "name_required" };
      if (!["percent", "amount"].includes(type)) return { error: "discount_type_invalid" };
      if (!(value > 0) || (type === "percent" && value > 100)) return { error: "discount_value_invalid" };
      if (!["all", "category"].includes(scope)) return { error: "scope_invalid" };
      if (scope === "category" && !["primary", "secondary", "minor", "vending", "production"].includes(category)) return { error: "category_invalid" };
      const data = { name, type, value, scope, category: scope === "category" ? category : null, active: p?.active !== false, note: str(p?.note, 200) || null };
      if (p?.id !== undefined && p?.id !== null && p?.id !== "") {
        if (!uuid.test(String(p.id))) return { error: "id_invalid" };
        data.id = String(p.id);
      }
      return { data };
    },
    async snapshot(db, p) {
      if (!p.id) return null;
      const { data } = await db.from("discounts").select("*").eq("id", p.id).maybeSingle();
      return data ?? null;
    },
    async apply(db, p) {
      const { id, ...fields } = p;
      if (id) {
        const { error } = await db.from("discounts").update(fields).eq("id", id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await db.from("discounts").insert(fields);
        if (error) throw new Error(error.message);
      }
    },
  },

  layout_upload: {
    // { area_id, path, filename, mime } → set the area's layout; { area_id, remove: true } → take it off
    validate(p) {
      const area_id = str(p?.area_id, 60);
      if (!area_id) return { error: "layout_fields_required" };
      if (p?.remove === true) return { data: { area_id, remove: true } };
      const path = str(p?.path, 300);
      const filename = str(p?.filename, 200);
      const mime = String(p?.mime || "");
      if (!filename) return { error: "layout_fields_required" };
      if (!LAYOUT_MIMES.includes(mime)) return { error: "file_type_not_allowed" };
      if (!path.startsWith("layout/")) return { error: "path_invalid" };
      return { data: { area_id, path, filename, mime } };
    },
    async snapshot(db, p) {
      const { data } = await db.from("area_layouts").select("*").eq("area_id", p.area_id).maybeSingle();
      return data ?? null;
    },
    async apply(db, p) {
      if (p.remove) {
        const { error } = await db.from("area_layouts").delete().eq("area_id", p.area_id);
        if (error) throw new Error(error.message);
        return;
      }
      const { error } = await db.from("area_layouts").upsert({ ...p, updated_at: new Date().toISOString() }, { onConflict: "area_id" });
      if (error) throw new Error(error.message);
    },
  },

  reference_doc: {
    validate(p) {
      const name = str(p?.name, 200);
      const active = p?.active !== false;
      if (p?.id) {
        if (!uuid.test(String(p.id))) return { error: "id_invalid" };
        return { data: { id: String(p.id), name, active, ...(p.path ? { path: str(p.path, 300), filename: str(p.filename, 200), mime: String(p.mime || "") } : {}) } };
      }
      const path = str(p?.path, 300), filename = str(p?.filename, 200), mime = String(p?.mime || "");
      if (!name || !path || !filename) return { error: "reference_fields_required" };
      if (!REF_MIMES.includes(mime)) return { error: "file_type_not_allowed" };
      if (!path.startsWith("ref/")) return { error: "path_invalid" };
      return { data: { name, path, filename, mime, active } };
    },
    async snapshot(db, p) {
      if (!p.id) return null;
      const { data } = await db.from("reference_docs").select("*").eq("id", p.id).maybeSingle();
      return data ?? null;
    },
    async apply(db, p) {
      if (p.id) {
        const { id, ...fields } = p;
        const { error } = await db.from("reference_docs").update(fields).eq("id", id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await db.from("reference_docs").insert(p);
        if (error) throw new Error(error.message);
      }
    },
  },
};

export const KIND_LABELS = {
  maintenance: "ปิดหรือเปิดระบบ", staff_create: "เพิ่มเจ้าหน้าที่", staff_update: "แก้ไขเจ้าหน้าที่",
  user_suspend: "ระงับบัญชี", user_restore: "เปิดใช้งานบัญชีอีกครั้ง", price_list_publish: "Price List",
  layout_upload: "ผังพื้นที่", revenue_code: "รหัสรายได้", discount: "ส่วนลด", reference_doc: "เอกสารอ้างอิง",
};
