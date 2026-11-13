// Maintenance switch (system_settings.key = 'maintenance').
// Non-admin roles and members are blocked while enabled = true. One message, one language.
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
    message: String(v.message || v.message_th || v.message_en || ""),
  };
}
