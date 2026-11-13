// Phase 1 change-request kinds. Each kind defines:
//  validate(payload)  → { data } | { error }
//  snapshot(db, data) → current value of what would change (stored as old_data)
//  apply(db, data)    → performs the change on the server (called only after approval)
import { getMaintenance } from "./maintenance.js";

const STAFF_ROLES = ["marketing", "reviewer", "executive", "admin"]; // manager_admin is never created by request
const COMPANY_DOMAIN = "@singhaestate.co.th";
const str = (v, max) => String(v ?? "").trim().slice(0, max);

// Deterministic JSON so two snapshots can be compared
export function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") {
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  }
  return JSON.stringify(v === undefined ? null : v);
}
export function same(a, b) {
  return stable(a ?? null) === stable(b ?? null);
}

export const KINDS = {
  maintenance: {
    validate(p) {
      const enabled = p?.enabled === true;
      const message_th = str(p?.message_th, 300);
      const message_en = str(p?.message_en, 300);
      if (enabled && !message_th) return { error: "message_th_required" };
      return { data: { enabled, message_th, message_en } };
    },
    async snapshot(db) {
      return await getMaintenance(db);
    },
    async apply(db, p) {
      const { error } = await db
        .from("system_settings")
        .upsert({ key: "maintenance", value: p }, { onConflict: "key" });
      if (error) throw new Error(error.message);
    },
  },

  staff_create: {
    validate(p) {
      const email = str(p?.email, 120).toLowerCase();
      const role = String(p?.role || "");
      const display_name = str(p?.display_name, 120);
      if (!email.endsWith(COMPANY_DOMAIN)) return { error: "email_domain_not_allowed" };
      if (!STAFF_ROLES.includes(role)) return { error: "role_invalid" };
      if (!display_name) return { error: "display_name_required" };
      return { data: { email, role, display_name } };
    },
    async snapshot(db, p) {
      const { data } = await db
        .from("staff_roles")
        .select("email, role, active")
        .eq("email", p.email)
        .maybeSingle();
      return data ?? null;
    },
    async apply(db, p) {
      const { error } = await db.from("staff_roles").insert({
        email: p.email, role: p.role, display_name: p.display_name, active: true,
      });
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
      if (p.target === "staff") {
        const { data } = await db.from("staff_roles").select("email, role, active").eq("email", p.email).maybeSingle();
        return data ?? null;
      }
      const { data } = await db.from("members").select("email, status").eq("email", p.email).maybeSingle();
      return data ?? null;
    },
    async apply(db, p) {
      if (p.target === "staff") {
        const { data: row } = await db.from("staff_roles").select("role").eq("email", p.email).maybeSingle();
        if (!row) throw new Error("not_found");
        if (row.role === "manager_admin") throw new Error("manager_admin_protected");
        const { error } = await db.from("staff_roles").update({ active: false }).eq("email", p.email);
        if (error) throw new Error(error.message);
      } else {
        const { data, error } = await db
          .from("members").update({ status: "suspended" }).eq("email", p.email).select("id");
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error("not_found");
      }
    },
  },
};

export const KIND_LABELS = {
  maintenance: "ปิดหรือเปิดระบบ",
  staff_create: "เพิ่มเจ้าหน้าที่",
  user_suspend: "ระงับบัญชี",
};
