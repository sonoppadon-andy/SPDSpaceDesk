# Decisions confirmed (Phase 1 input)

1. Manager Admin: `it.trainee@singhaestate.co.th` (staging). Must be in group `SPD Space Desk Staff` in the Sproperty tenant.
2. Revenue codes: confirmed defaults.
   - deposit `DPDE`, fee `SEEV`, electricity flat `ELEF`, electricity meter `ELEU`, Profit Center `SPD_PZX`.
3. Discounts: structure only. Marketing may choose any discount type. No extra fields (no dates, no caps) for now.
4. Reference documents: sample names: ระเบียบการจอง, แบบฟอร์ม, ตัวอย่างสัญญา. Formats: PDF, Word, Excel, images.
5. Layouts: PDF and images only. Excel/CSV viewing is removed from the layout feature.
6. Maintenance message: one language only (single `message` field).
7. Member documents (sign-up and status page):
   - Each kind (`bank_copy`, `contract_doc`) may hold several files. Limit stays PDF/JPG/PNG, 10 MB per file.
   - The sign-up form uploads files right after `/api/member/register`, using the applicant token it returns.
   - At least one bank account copy is required: checked on the form, and marketing cannot approve without one (`bank_copy_missing`).
   - Applicants can remove a file attached by mistake (`POST /api/member/docs { op:"delete", id }`) only while the
     application is `pending_marketing` or `needs_fix`. The last bank copy cannot be removed; upload the correct one first.
   - `doc_checklist` is now `{ items: { id_card, house_reg, company_cert, poa, pp20 } }`. Older rows may hold `{ contractDocsReady }`.
8. Area layouts:
   - Bulk import: `node scripts/import-layouts.mjs --dir <folder> --as <admin e-mail> [--dry-run]`. File names are area ids
     (`amphitheatre.png`, `sqa-a+sqa-b.png` for one file shared by several areas). It uploads to the private `layouts`
     bucket and creates one pending `layout_upload` request per area; Manager Admin approves as usual.
   - Members see a "ดูผังพื้นที่ · View layout" button under the area picker when the area has an approved layout
     (`GET /api/member/availability?layout=<area id>` returns a 10-minute link).
