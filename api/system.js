// Public system endpoints: config, health, maintenance status
import config from "../lib/handlers/config.js";
import health from "../lib/handlers/health.js";
import maintenance from "../lib/handlers/maintenance.js";
import { json } from "../lib/http.js";

const ROUTES = { config, health, maintenance };

export default function handler(req, res) {
  const fn = ROUTES[req.query?.action];
  if (!fn) return json(res, 404, { error: "not_found" });
  return fn(req, res);
}
