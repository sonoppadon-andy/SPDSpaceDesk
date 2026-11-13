// Server-side Supabase client (service role). Never import this from browser code.
import { createClient } from "@supabase/supabase-js";
import { requireEnv } from "./env.js";

export function adminClient() {
  return createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
