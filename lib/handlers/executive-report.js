// GET /api/executive/report?from=YYYY-MM-DD&to=YYYY-MM-DD → Excel of approved bookings whose event dates fall in the range
import XLSX from "xlsx";
import { adminClient } from "../supabase.js";
import { requireStaff } from "../staff.js";
import { json } from "../http.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method_not_allowed" });
  const auth = await requireStaff(req, res, ["executive"]);
  if (!auth) return;
  const from = String(req.query?.from || ""), to = String(req.query?.to || "");
  if (!DATE.test(from) || !DATE.test(to) || to < from) return json(res, 400, { error: "date_invalid" });

  const db = adminClient();
  const { data: rows, error } = await db.from("bookings")
    .select("ref_code, member_id, event_name, area_id, start_date, end_date, billing_mode, qty, total_area_fee, total_deposit, price_year")
    .eq("status", "approved").lte("start_date", to).gte("end_date", from)
    .order("start_date", { ascending: true });
  if (error) return json(res, 500, { error: "server_error" });

  const memberIds = [...new Set((rows || []).map((r) => r.member_id))];
  const company = {}, areaName = {}, approvedBy = {};
  if (memberIds.length) {
    const { data: ms } = await db.from("members").select("id, company_name").in("id", memberIds);
    for (const m of ms || []) company[m.id] = m.company_name;
  }
  const { data: areas } = await db.from("areas").select("id, name");
  for (const a of areas || []) areaName[a.id] = a.name;
  const ids = (rows || []).map((r) => r.ref_code);
  const { data: ap } = await db.from("bookings").select("id, ref_code").in("ref_code", ids.length ? ids : ["-"]);
  const refToId = Object.fromEntries((ap || []).map((b) => [b.ref_code, b.id]));
  const idList = Object.values(refToId);
  if (idList.length) {
    const { data: dec } = await db.from("booking_approvals").select("booking_id, actor_name, decided_at")
      .in("booking_id", idList).eq("stage", "executive");
    for (const d of dec || []) approvedBy[d.booking_id] = d;
  }

  const data = (rows || []).map((r) => {
    const d = approvedBy[refToId[r.ref_code]] || {};
    return {
      "รหัสคำขอ": r.ref_code,
      "บริษัท": company[r.member_id] || "-",
      "กิจกรรม": r.event_name,
      "พื้นที่": areaName[r.area_id] || r.area_id,
      "วันเริ่ม": r.start_date,
      "วันสิ้นสุด": r.end_date,
      "รูปแบบ": r.billing_mode === "day" ? "รายวัน" : "รายสัปดาห์",
      "จำนวน": r.qty,
      "ค่าบริการ (บาท)": Number(r.total_area_fee || 0),
      "เงินประกัน (บาท)": Number(r.total_deposit || 0),
      "ผู้อนุมัติ": d.actor_name || "-",
      "วันเวลาที่อนุมัติ": d.decided_at ? new Date(d.decided_at).toLocaleString("th-TH") : "-",
    };
  });

  const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ "หมายเหตุ": "ไม่มีรายการที่อนุมัติในช่วงนี้" }]);
  ws["!cols"] = [{ wch: 14 }, { wch: 28 }, { wch: 24 }, { wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 8 }, { wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 22 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "อนุมัติแล้ว");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="approved-bookings_${from}_${to}.xlsx"`);
  return res.status(200).send(buf);
}
