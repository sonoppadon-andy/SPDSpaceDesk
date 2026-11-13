import { json } from "./_lib/http.js";

export default function handler(req, res) {
  json(res, 200, { ok: true, env: process.env.APP_ENV || "unknown", time: new Date().toISOString() });
}
