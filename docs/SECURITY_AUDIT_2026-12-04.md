# รายงานตรวจสอบความปลอดภัย — SPDSpaceDesk

- **วันที่ตรวจ:** 4 ธันวาคม 2026
- **Repository:** [`sonoppadon-andy/SPDSpaceDesk`](https://github.com/sonoppadon-andy/SPDSpaceDesk)
- **Revision ที่ตรวจ:** `2ef00f0a170b39657848e8b9efa9f49190f64128` (`main` ณ เวลาตรวจ)
- **วิธีตรวจ:** Static code review ของเส้นทาง authentication/OTP, applicant/member document upload, staff authorization, booking และการตั้งค่า deploy
- **ข้อจำกัด:** เป็นการตรวจซอร์สโค้ด ไม่ได้ทดสอบระบบที่ deploy จริง, Supabase Storage bucket settings, Azure tenant configuration, dependency CVEs หรือทำ penetration test ผลจึงไม่ใช่การรับรองว่าไม่พบช่องโหว่อื่น

## สรุปผล

พบประเด็นที่ควรแก้ **2 รายการระดับสูง/ปานกลาง** และข้อเสนอแนะ hardening อีก 2 รายการ โดยประเด็นเร่งด่วนคือการจำกัดจำนวนครั้ง OTP ที่อาจถูกข้ามได้เมื่อส่งคำขอพร้อมกัน และการยืนยันเอกสารที่ไม่ได้ตรวจว่ามีไฟล์อยู่จริงก่อนนับว่าแนบแล้ว

| ระดับ | จำนวน |
|---|---:|
| สูง (High) | 1 |
| ปานกลาง (Medium) | 1 |
| ต่ำ / Hardening | 2 |

---

## รายการค้นพบ

### SEC-01 — จำกัดการลอง OTP แบบไม่ atomic; คำขอพร้อมกันอาจข้ามเพดาน

**ระดับ: สูง (High)**  
**หมวดหมู่:** Authentication / Brute force protection  
**ไฟล์:** [`lib/handlers/verify-otp.js`](https://github.com/sonoppadon-andy/SPDSpaceDesk/blob/2ef00f0a170b39657848e8b9efa9f49190f64128/lib/handlers/verify-otp.js#L14-L42), [`lib/handlers/applicant-verify-otp.js`](https://github.com/sonoppadon-andy/SPDSpaceDesk/blob/2ef00f0a170b39657848e8b9efa9f49190f64128/lib/handlers/applicant-verify-otp.js#L19-L28)

**หลักฐาน:** Handler อ่านค่า `attempts`, ตรวจว่าไม่เกิน `OTP_MAX_ATTEMPTS` แล้วจึงอัปเดตเป็น `otp.attempts + 1` แยกจากการตรวจรหัสและการตั้ง `used: true` การอัปเดตไม่ได้ทำแบบ atomic/มีเงื่อนไข compare-and-set

**ผลกระทบ:** เมื่อมีการส่งคำขอตรวจ OTP หลายรายการพร้อมกัน แต่ละรายการอาจอ่านค่า attempts เดิมก่อนที่รายการอื่นจะบันทึกค่าใหม่ ทำให้การจำกัด 5 ครั้งไม่เป็นเพดานที่เชื่อถือได้ และอาจตรวจรหัสซ้ำพร้อมกันได้ ความเสี่ยงคือการเพิ่มโอกาสเดารหัส OTP และเข้าสู่บัญชีสมาชิกโดยไม่ได้รับอนุญาต

**แนวทางแก้ไข:** ย้ายการตรวจและนับความพยายามไปทำใน PostgreSQL RPC/transaction ที่ล็อกแถว OTP หรือใช้ atomic update เช่น update แบบ `attempts = attempts + 1` พร้อมเงื่อนไข `used = false AND attempts < 5` แล้วตรวจจำนวนแถวที่เปลี่ยน ให้การใช้ OTP สำเร็จเกิดได้ครั้งเดียวด้วย conditional update เช่นกัน เพิ่ม rate limit ต่อ IP และต่อบัญชี/email ที่ API gateway หรือระบบ rate-limit ที่ใช้ storage กลาง

**การตรวจยืนยันหลังแก้:** ยิงคำขอตรวจ OTP พร้อมกันจำนวนมากด้วย OTP ที่ไม่ถูกต้องและยืนยันว่าไม่เกิน 5 ครั้งถูกประมวลผล รวมถึงคำขอรหัสถูกพร้อมกันต้องมีเพียงคำขอเดียวที่สำเร็จ

---

### SEC-02 — ยืนยัน metadata เอกสารได้โดยไม่ตรวจว่ามีไฟล์จริง

**ระดับ: ปานกลาง (Medium)**  
**หมวดหมู่:** Upload validation / Business logic integrity  
**ไฟล์:** [`lib/handlers/member-docs.js`](https://github.com/sonoppadon-andy/SPDSpaceDesk/blob/2ef00f0a170b39657848e8b9efa9f49190f64128/lib/handlers/member-docs.js#L82-L99), [`lib/handlers/marketing-review.js`](https://github.com/sonoppadon-andy/SPDSpaceDesk/blob/2ef00f0a170b39657848e8b9efa9f49190f64128/lib/handlers/marketing-review.js#L46-L51)

**หลักฐาน:** `confirm` ตรวจเพียงว่า path ขึ้นต้นด้วย member ID และ kind ที่ส่งมา ก่อน insert metadata ลง `member_documents` โดยไม่ได้ยืนยันว่า path นั้นเคยออกจาก `upload-url` หรือมี object อยู่ใน Storage จริง ส่วนการอนุมัติสมาชิกตรวจว่ามีแถว `bank_copy` อย่างน้อยหนึ่งแถว

**ผลกระทบ:** ผู้สมัครที่ผ่านการยืนยันตัวตนของตนเองอาจสร้าง metadata ของสำเนาบัญชีธนาคารโดยไม่อัปโหลดไฟล์จริง ทำให้เงื่อนไข “มีสำเนาบัญชีธนาคารก่อนอนุมัติ” ถูกข้ามได้ และอาจทำให้ฝ่ายตรวจเห็นรายการเอกสารที่เปิดไม่ได้

**แนวทางแก้ไข:** ก่อนบันทึก confirmation ให้ server ตรวจ object ใน bucket ด้วย service role ว่ามีอยู่จริง, อยู่ใต้ member/kind ที่ถูกต้อง, ขนาดไม่เกินกำหนด และ metadata/MIME ตรงตามนโยบาย อย่าใช้ค่า `size`/`mime` ที่ client แจ้งเป็นหลักฐานเพียงอย่างเดียว พิจารณาเก็บสถานะ upload intent ที่ server ออกให้และยอมรับ confirmation ได้เฉพาะ intent ที่ยังใช้ได้

**การตรวจยืนยันหลังแก้:** ส่ง `confirm` ด้วย path ที่ไม่ได้อัปโหลดจริง และยืนยันว่า API ปฏิเสธและไม่สร้างแถวเอกสาร

---

### SEC-03 — การตรวจ cooldown ของ OTP แยกจากการสร้าง OTP

**ระดับ: ต่ำ (Low) / ปรับปรุงการป้องกัน abuse**  
**หมวดหมู่:** Rate limiting / Email abuse  
**ไฟล์:** [`lib/handlers/request-otp.js`](https://github.com/sonoppadon-andy/SPDSpaceDesk/blob/2ef00f0a170b39657848e8b9efa9f49190f64128/lib/handlers/request-otp.js#L34-L50), [`lib/handlers/applicant-request-otp.js`](https://github.com/sonoppadon-andy/SPDSpaceDesk/blob/2ef00f0a170b39657848e8b9efa9f49190f64128/lib/handlers/applicant-request-otp.js#L29-L36)

**หลักฐาน:** ทั้งสอง handler อ่าน OTP ล่าสุดเพื่อตรวจ cooldown 60 วินาที แล้วค่อย insert OTP แยกคำสั่ง จึงมี race condition หากคำขอชนกัน นอกจากนี้ไม่เห็น rate limit ต่อ IP ในโค้ดที่ตรวจ (มี Turnstile verification ซึ่งช่วยลด automated abuse แต่ไม่ใช่ quota/rate limit)

**ผลกระทบ:** คำขอพร้อมกันอาจส่งอีเมล OTP หลายฉบับในช่วง cooldown หรือถูกใช้ก่อกวนผู้ใช้และเพิ่มค่าใช้จ่ายบริการอีเมล

**แนวทางแก้ไข:** ใช้ transaction/RPC หรือ rate-limit key แบบ atomic ต่อ email และ IP; กำหนด quota รายชั่วโมง/รายวัน และจำกัดจำนวนคำขอทั้งหมดต่อ IP โดยพิจารณา proxy headers จาก trusted platform เท่านั้น

---

### SEC-04 — ไม่มี Content Security Policy ใน response headers

**ระดับ: ต่ำ (Low) / Hardening**  
**หมวดหมู่:** Security configuration  
**ไฟล์:** [`vercel.json`](https://github.com/sonoppadon-andy/SPDSpaceDesk/blob/2ef00f0a170b39657848e8b9efa9f49190f64128/vercel.json#L4-L24)

**หลักฐาน:** กำหนด `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` และ HSTS แล้ว แต่ไม่พบ CSP หรือ `Permissions-Policy` ในชุด headers นี้

**ผลกระทบ:** หากมี XSS หรือเนื้อหาจากแหล่งภายนอกถูกโจมตี ไม่มี CSP เป็นชั้นช่วยจำกัดการโหลด/รันสคริปต์ ทั้งนี้การไม่มี CSP เพียงอย่างเดียวไม่ยืนยันว่ามี XSS ที่ exploit ได้

**แนวทางแก้ไข:** เพิ่ม CSP แบบเริ่มต้นในโหมด Report-Only เพื่อรวบรวมการละเมิดก่อน แล้วค่อยบังคับใช้ โดยอนุญาตเฉพาะ origin ที่จำเป็น (ปัจจุบันมี Supabase, jsDelivr, Cloudflare Turnstile และ Google Fonts) หลีกเลี่ยง `unsafe-inline` หากปรับ inline scripts/styles ได้ และเพิ่ม `Permissions-Policy` ตามฟีเจอร์ที่ใช้งานจริง

---

## จุดควบคุมที่พบว่ามีอยู่แล้ว

- ใช้ Supabase `auth.getUser(token)` ฝั่ง server ตรวจ access token และตรวจ role จาก `staff_roles` ก่อนดำเนินการของ staff
- ใช้ HMAC กับ OTP และเปรียบเทียบค่าแบบ constant-time; ตั้งอายุ OTP 5 นาทีและกำหนดเพดานพยายาม 5 ครั้ง (แต่การบังคับเพดานมี race ตาม SEC-01)
- เปิด RLS ใน migration หลักและระบุว่า sensitive tables เข้าถึงผ่าน server/service role
- Storage buckets ถูกกำหนดเป็น private ใน migrations และใช้ signed URLs ระยะสั้น
- หน้าเว็บส่วนใหญ่ใช้ `textContent` หรือ escape ค่าเมื่อแสดง HTML; จากส่วนที่ตรวจไม่พบหลักฐาน XSS ที่ยืนยันได้
- ในไฟล์สำคัญที่ตรวจไม่พบ Supabase service-role key หรือ OTP/Turnstile secret แบบ hardcoded; config endpoint ส่ง Supabase anon key ซึ่งเป็น public client key ตามรูปแบบการใช้งาน แต่ต้องแน่ใจว่า RLS/policies และ bucket settings ใน production ตรงกับ migrations

## ลำดับการแก้ไขที่แนะนำ

1. **เร่งด่วน:** แก้ SEC-01 ด้วย atomic OTP attempt/consume และทดสอบ concurrency
2. **ก่อนใช้งานจริง:** แก้ SEC-02 ด้วยการตรวจ object จริงก่อนบันทึกเอกสาร/อนุมัติ
3. เพิ่ม rate limit แบบ atomic ตาม SEC-03
4. เพิ่ม CSP แบบ Report-Only แล้วค่อย enforce ตาม SEC-04
5. ทำ runtime validation เพิ่มเติมใน Supabase/Vercel: RLS ทุกตาราง, bucket size/MIME limits, secret scope, Azure tenant allowlist และ production environment variables

---

**หมายเหตุ:** รายงานนี้เป็นผล static review จาก revision ที่ระบุ ไม่ได้แก้ไขโค้ดหรือทดสอบโจมตีระบบ production
