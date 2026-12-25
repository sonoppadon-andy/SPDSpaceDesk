// GET /api/staff/report?type=bookings|members&from=YYYY-MM-DD&to=YYYY-MM-DD&status=… → Excel (.xlsx)
//  marketing: bookings (event dates overlap the range) or member applications (applied within the range)
//             status: all | pending | approved | rejected
//  reviewer:  bookings that reached the reviewer; status: all | pending_reviewer | forwarded | returned
// Amounts are ex-VAT. A request's electricity / other charges are listed once, on its first area.
import XLSX from "xlsx";
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";
import { chargesForGroups } from "../booking-files.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const B_STATUS = { pending_marketing: "รอการตลาดตรวจ", pending_reviewer: "รอผู้ตรวจสอบ", pending_executive: "รอผู้บริหารอนุมัติ",
  approved: "อนุมัติแล้ว", rejected: "ไม่อนุมัติ / ปฏิเสธ", returned: "ส่งกลับให้ลูกค้าแก้ไข" };
const M_STATUS = { pending_marketing: "รอตรวจ", needs_fix: "ส่งกลับให้แก้ไข", approved: "อนุมัติแล้ว", rejected: "ไม่อนุมัติ", suspended: "ระงับ" };
const thTime = (t) => t ? new Date(t).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }) : "-";

function send(res, sheetName, rows, cols, filename) {
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ "หมายเหตุ": "ไม่มีรายการในช่วงที่เลือก" }]);
  ws["!cols"] = cols.map((w) => ({ wch: w }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  return res.status(200).send(buf);
}

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["marketing", "reviewer"]);
  if (!auth) return;
  const role = auth.staff.role || auth.role;
  const type = String(req.query?.type || "bookings");
  const status = String(req.query?.status || "all");
  const from = String(req.query?.from || ""), to = String(req.query?.to || "");
  const count = String(req.query?.count || "") === "1";
  if (!DATE.test(from) || !DATE.test(to) || to < from) return json(res, 400, { error: "date_invalid" });
  if (role === "reviewer" && type !== "bookings") return json(res, 403, { error: "forbidden" });
  const db = adminClient();

  // ----- member applications (marketing) -----
  if (type === "members") {
    const want = { all: null, pending: ["pending_marketing", "needs_fix"], approved: ["approved"], rejected: ["rejected"] }[status];
    if (want === undefined) return json(res, 400, { error: "status_invalid" });
    let q = db.from("members").select("id, ref_code, company_name, address, tax_id, phone, email, status, created_at, approved_at")
      .gte("created_at", from + "T00:00:00+07:00").lte("created_at", to + "T23:59:59+07:00").order("created_at", { ascending: true });
    if (want) q = q.in("status", want);
    const { data: ms, error } = await q;
    if (error) return json(res, 500, { error: "server_error" });
    if (count) return json(res, 200, { count: (ms || []).length });
    const last = {};
    const ids = (ms || []).map((m) => m.id);
    if (ids.length) {
      const { data: h } = await db.from("member_status_history").select("member_id, created_at").in("member_id", ids).order("created_at", { ascending: true });
      for (const r of h || []) last[r.member_id] = r.created_at;
    }
    const rows = (ms || []).map((m) => ({
      "รหัสอ้างอิง": m.ref_code, "บริษัท": m.company_name, "ที่อยู่": m.address, "เลขประจำตัวผู้เสียภาษี": m.tax_id,
      "เบอร์โทร": m.phone, "อีเมล": m.email, "สถานะ": M_STATUS[m.status] || m.status,
      "วันที่สมัคร": thTime(m.created_at), "วันที่อัปเดตล่าสุด": thTime(last[m.id] || m.created_at),
    }));
    return send(res, "ใบสมัครสมาชิก", rows, [14, 30, 40, 16, 13, 28, 16, 20, 20], `members_${from}_${to}.xlsx`);
  }
  if (type !== "bookings") return json(res, 400, { error: "type_invalid" });

  // ----- booking requests -----
  let q = db.from("bookings")
    .select("id, ref_code, group_code, member_id, event_name, area_id, start_date, end_date, total_area_fee, list_area_fee, total_deposit, status, created_at")
    .lte("start_date", to).gte("end_date", from).order("start_date", { ascending: true }).limit(5000);
  if (role === "marketing") {
    const want = { all: null, pending: ["pending_marketing", "pending_reviewer", "pending_executive", "returned"], approved: ["approved"], rejected: ["rejected"] }[status];
    if (want === undefined) return json(res, 400, { error: "status_invalid" });
    if (want) q = q.in("status", want);
  } else if (!["all", "pending_reviewer", "forwarded", "returned"].includes(status)) return json(res, 400, { error: "status_invalid" });
  const { data: all, error } = await q;
  if (error) return json(res, 500, { error: "server_error" });

  const ids = (all || []).map((b) => b.id);
  const dec = {}, lastAt = {};
  if (ids.length) {
    const { data: ap } = await db.from("booking_approvals").select("booking_id, stage, decision, actor_name, decided_at, comment").in("booking_id", ids);
    for (const a of ap || []) {
      (dec[a.booking_id] ||= {})[a.stage] = a;
      if (!lastAt[a.booking_id] || a.decided_at > lastAt[a.booking_id]) lastAt[a.booking_id] = a.decided_at;
    }
  }
  let rowsB = all || [];
  if (role === "reviewer") {
    rowsB = rowsB.filter((b) => {
      const r = dec[b.id]?.reviewer;
      if (status === "pending_reviewer") return b.status === "pending_reviewer";
      if (status === "forwarded") return r?.decision === "forward";
      if (status === "returned") return r?.decision === "return";
      return b.status === "pending_reviewer" || !!r;
    });
  }
  if (count) return json(res, 200, { count: rowsB.length });

  const memberIds = [...new Set(rowsB.map((b) => b.member_id))];
  const company = {}, areaName = {};
  if (memberIds.length) {
    const { data: ms } = await db.from("members").select("id, company_name").in("id", memberIds);
    for (const m of ms || []) company[m.id] = m.company_name;
  }
  const { data: areas } = await db.from("areas").select("id, name");
  for (const a of areas || []) areaName[a.id] = a.name;
  const charges = role === "marketing" ? await chargesForGroups(db, rowsB.map((b) => b.group_code || b.ref_code)) : {};
  const firstOfGroup = new Set();

  const rows = rowsB.map((b) => {
    const g = b.group_code || b.ref_code;
    const list = Number(b.list_area_fee ?? b.total_area_fee ?? 0), offer = Number(b.total_area_fee || 0);
    const row = {
      "รหัส": b.ref_code, "คำขอ": g, "ชื่องาน": /^งาน/.test(b.event_name) ? b.event_name : "งาน " + b.event_name,
      "บริษัท": company[b.member_id] || "-", "พื้นที่": areaName[b.area_id] || b.area_id, "วันเริ่ม": b.start_date, "วันสิ้นสุด": b.end_date,
      "Price List (บาท)": list, "ค่าบริการ ไม่รวม VAT (บาท)": offer,
    };
    if (role === "marketing") {
      const first = !firstOfGroup.has(g); firstOfGroup.add(g);
      const cs = first ? charges[g] || [] : [];
      row["ค่าไฟ ไม่รวม VAT (บาท)"] = cs.filter((c) => c.kind === "electricity").reduce((s, c) => s + c.amount, 0);
      row["ค่าบริการอื่น ไม่รวม VAT (บาท)"] = cs.filter((c) => c.kind === "other").reduce((s, c) => s + c.amount, 0);
    }
    row["เงินประกัน ไม่รวม VAT (บาท)"] = Number(b.total_deposit || 0);
    row["ราคาต่ำกว่า price list"] = offer < list ? "ใช่ (ต่ำกว่า " + (list - offer).toLocaleString("th-TH") + ")" : "-";
    if (role === "reviewer") {
      const r = dec[b.id]?.reviewer;
      row["ความเห็นผู้ตรวจสอบ"] = r?.comment || "";
      row["ผลการตรวจ"] = r ? (r.decision === "forward" ? "ส่งต่อผู้บริหาร" : "ส่งกลับการตลาด") + " · " + (r.actor_name || "") + " · " + thTime(r.decided_at) : "รอตรวจ";
    }
    row["สถานะ"] = B_STATUS[b.status] || b.status;
    row["วันที่อัปเดตล่าสุด"] = thTime(lastAt[b.id] || b.created_at);
    return row;
  });
  const cols = role === "marketing" ? [12, 12, 26, 26, 22, 11, 11, 14, 16, 14, 16, 16, 20, 20, 20] : [12, 12, 26, 26, 22, 11, 11, 14, 16, 16, 20, 30, 36, 20, 20];
  return send(res, role === "marketing" ? "คำขอจองพื้นที่" : "คำขอที่ตรวจ", rows, cols, `bookings_${role}_${from}_${to}.xlsx`);
}
