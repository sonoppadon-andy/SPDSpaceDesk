// GET /api/member/me  (Authorization: Bearer <member session>)
// Returns the signed-in member's application status and their bookings.
// Staff (Azure) sessions are refused here.
import { adminClient } from "../supabase.js";
import { isAzureUser } from "../session-kind.js";
import { json } from "../http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });

  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return json(res, 401, { error: "not_signed_in" });

  const db = adminClient();
  const { data: au, error: authErr } = await db.auth.getUser(token);
  if (authErr || !au?.user) return json(res, 401, { error: "not_signed_in" });
  const user = au.user;
  if (isAzureUser(user)) return json(res, 403, { error: "staff_session" });

  const { data: member } = await db
    .from("members")
    .select("id, ref_code, company_name, address, phone, email, tax_id, status, doc_checklist, review_note, approved_at, created_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member) return json(res, 404, { error: "not_member" });

  const { data: bookings, error: bookErr } = await db
    .from("bookings")
    .select("id, event_name, area_id, start_date, end_date, status, created_at")
    .eq("member_id", member.id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (bookErr) return json(res, 500, { error: "server_error" });

  return json(res, 200, { member, bookings: bookings || [] });
}
