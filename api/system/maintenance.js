// GET /api/system/maintenance  (public: only the message and the on/off flag)
import { getMaintenance } from "../_lib/maintenance.js";
import { json } from "../_lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  return json(res, 200, await getMaintenance());
}
