// Maintenance switch (system_settings.key = 'maintenance').
// Non-admin roles and members are blocked while enabled = true.
import { adminClient } from "./supabase.js";

export async function getMaintenance(db) {
  const client = db || adminClient();
  const { data } = await client
    .from("system_settings")
    .select("value")
    .eq("key", "maintenance")
    .maybeSingle();
  const v = data?.value || {};
  return {
    enabled: v.enabled === true,
    message_th: String(v.message_th || ""),
    message_en: String(v.message_en || ""),
  };
}
