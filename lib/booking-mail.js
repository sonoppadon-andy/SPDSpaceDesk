// E-mails the member when a booking request is returned, rejected or approved.
// A mail failure never undoes the decision; the caller gets "sent" | "failed" | "not_sent".
import { sendMail } from "./mail.js";

const SUBJECT = {
  returned: "SPD Space Desk — ส่งกลับเพื่อปรับปรุงข้อมูล / Request returned for update",
  rejected: "SPD Space Desk — ปฏิเสธคำขอจอง / Booking request rejected",
  approved: "SPD Space Desk — อนุมัติคำขอจองแล้ว / Booking request approved",
};
const LINE = {
  returned: "คำขอนี้ถูกส่งกลับเพื่อปรับปรุงข้อมูล กรุณาเข้าสู่ระบบเพื่อแก้ไขแล้วส่งใหม่",
  rejected: "คำขอนี้ไม่ได้รับการอนุมัติ",
  approved: "คำขอนี้ได้รับการอนุมัติแล้ว ฝ่ายการตลาดจะติดต่อเรื่องใบเสนอราคา",
};

export async function notifyMember(db, booking, outcome, note) {
  try {
    const { data: m } = await db.from("members").select("email, company_name").eq("id", booking.member_id).maybeSingle();
    if (!m?.email) return "not_sent";
    const name = /^งาน/.test(booking.event_name) ? booking.event_name : "งาน " + booking.event_name;
    await sendMail({
      to: m.email,
      subject: SUBJECT[outcome],
      text: `${name} (รหัส ${booking.ref_code})\n${LINE[outcome]}` + (note ? `\nหมายเหตุ: ${note}` : "") +
        `\n\nRequest ${booking.ref_code}: ${outcome}.` + (note ? ` Note: ${note}` : ""),
    });
    return "sent";
  } catch (_) { return "failed"; }
}
