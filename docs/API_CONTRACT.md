# API contract: demo UI → production backend

Step 1 of the port. Every backend call the demo UI makes, mapped to the production endpoint
that replaces it. The demo's in-browser engine (`SPD.demo.engine`, `SPD.api`, `SPD.rpc`,
`SPD.sb`) is removed once each row is implemented.

Status: `todo` = not implemented, `decide` = needs a decision before building, `drop` = not needed in the new auth model.

| Demo call | Who | Production replacement | Backed by | Status |
|---|---|---|---|---|
| `SPD.api("/api/register")` | visitor | `POST /api/member/register` (creates pending member, ref code, e-mail confirmation) | `members` | todo |
| `SPD.api("/api/member/status")` | visitor | `POST /api/member/status` (ref + e-mail → status only, no personal data) | `members` | todo |
| `SPD.api("/api/member/resubmit")` | visitor | `POST /api/member/resubmit` (only when status = `needs_fix`) | `members` | todo |
| `SPD.api("/api/auth/forgot")` | member | none: sign-in is e-mail + OTP | — | drop |
| `SPD.api("/api/member/set-password")` | member | none: no passwords for members | — | drop |
| member sign-in (password) | member | `POST /api/auth/member/request-otp` and `verify-otp` | `member_otps` | done (scaffold) |
| `SPD.rpc("track_booking")` | member | `POST /api/member/bookings/track` (ref + e-mail + OTP session) | `bookings` | todo |
| `SPD.rpc("area_availability")` | member | `GET /api/areas/availability?area&start&end` (returns only free / taken, no other customers' names) | `bookings` | todo |
| booking create / edit | member | `POST /api/member/bookings`, `PATCH /api/member/bookings/:id` (only while pending) | `bookings` | todo |
| `SPD.saveFile` (attachments) | member, marketing | signed upload to Storage bucket `member-docs` / `payment-proofs` / `layouts` | Storage | todo |
| quote signed upload, invoice export, payment confirm | member, marketing | `POST /api/bookings/:id/quote`, `POST /api/bookings/:id/payment`, `POST /api/bookings/:id/confirm` | `booking_fulfilment` | todo |
| `SPD.api("/api/bookings/remind")` | marketing | `POST /api/bookings/:id/remind` (sends via Graph, logs `reminder_count`) | `booking_fulfilment` | todo |
| `SPD.api("/api/members/review")` | marketing | `POST /api/members/:id/review` (approve / return with note; approve creates Auth user) | `members`, Auth | todo |
| `SPD.rpc("my_roles")` | staff | `GET /api/staff/me` (roles from `staff_roles` for the Azure AD user) | `staff_roles` | todo, after SSO |
| `SPD.sb.from("staff_roles")` (admin list) | admin | `GET /api/admin/staff` | `staff_roles` | todo |
| `SPD.api("/api/admin/change")` (users, price list, layouts, revenue codes, discounts, reference docs, maintenance) | admin | `POST /api/admin/changes` (creates `change_requests`, status pending) | `change_requests` | todo |
| `SPD.api("/api/admin/change", {action:"cancel"})` | admin | `POST /api/admin/changes/:id/cancel` | `change_requests` | todo |
| `SPD.api("/api/admin/decide")` | manager_admin | `POST /api/admin/changes/:id/decide` (approve applies the change on the server, reject keeps old data) | `change_requests`, target tables | todo |
| booking decisions (marketing → reviewer → executive) | staff | `POST /api/bookings/:id/decide` (enforces order and writes `booking_approvals` with name and timestamp) | `bookings`, `booking_approvals` | todo |
| Excel export (executive) | executive | `GET /api/reports/approved.xlsx?from&to` | `bookings` | todo |

## Decisions needed before building

1. **Staff sign-in before SSO is ready.** Option A: keep no staff login until Azure AD is approved. Option B: a temporary Supabase email+password for staff in staging only. Recommendation: A for production, B only on staging.
2. **Booking visibility for members.** `area_availability` returns only free/taken so one member cannot see another member's event name.
3. **Quote / invoice storage.** Store the signed PDF in Storage (`layouts` or a new `quotes` bucket) and keep the path in `booking_fulfilment`.
4. **Schema gaps.** The 0001 schema has no tables yet for: revenue codes, discounts, reference documents, maintenance mode details, or layout files per area. Plan `0002_*.sql` before porting those screens.

## Port order (one step per approval)

1. Remove every `DEMO_PW` / `DEMO_MEMBER_PW` reference and the in-browser engine. Keep the screens, with calls stubbed to `todo` endpoints.
2. Member: register, status, resubmit, OTP sign-in (wire the scaffold endpoints into the real UI).
3. Member: book, edit while pending, track, upload documents.
4. Marketing: review members, review bookings, quote, invoice, confirm payment.
5. Reviewer and executive decisions, Excel export.
6. Admin change requests and Manager Admin decisions.
7. Staff SSO replaces the temporary staff login.
