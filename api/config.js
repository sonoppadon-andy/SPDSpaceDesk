// Public config for the browser (no secrets here).
import { json } from "./_lib/http.js";

export default function handler(req, res) {
  json(res, 200, {
    supabaseUrl: process.env.SUPABASE_URL,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || "",
    env: process.env.APP_ENV || "staging",
  });
}
