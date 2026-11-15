# Phase 1: change requests (admin proposes, manager_admin decides)

## Run order (staging)
1. `supabase/migrations/0003_change_requests.sql` (SQL editor)
2. Deploy the branch. Vercel env does not change.

Note: the Sproperty domain change for `staff_roles` is now `0004`, not `0003`.

## Kinds implemented in phase 1
| kind | created by | applied on approval |
|---|---|---|
| `maintenance` | admin | updates `system_settings.maintenance` |
| `staff_create` | admin | inserts a `staff_roles` row (`@singhaestate.co.th`, not manager_admin) |
| `user_suspend` | admin | staff: `active = false`; member: `status = suspended` (suspend, never delete) |

Other kinds (price list, layouts, revenue codes, discounts, reference docs) return `kind_not_available` until their phase.

## Rules enforced on the server
- Only admin creates requests, and only manager_admin decides.
- Requester cannot approve their own request (`self_approval_forbidden`).
- Approve re-reads the current value. If it changed since the request, nothing is applied and the request becomes `failed` with `data_changed`.
- Every create, cancel, approve, reject, conflict and failure is written to `audit_log`.
- Maintenance mode blocks non-admin staff (`503 maintenance`) and members (sign-in and registration).

## Test checklist (staging)
1. Admin opens **ปิดหรือเปิดระบบ**, submits a request with a Thai message and a reason. Status shows `pending`.
2. Admin cannot see the request in **คำขอจากแอดมิน** (manager view only).
3. Manager_admin account: open **คำขอจากแอดมิน**, approve. Maintenance mode turns on. Member sign-in shows maintenance.
4. Admin signs in during maintenance and still works. Marketing account is blocked.
5. Turn maintenance off with another request. Confirm `system_settings` and `audit_log` rows.
6. Create a staff request for a test address, approve. Row appears in `staff_roles` with `active = true`.
7. Suspend that test address. Row shows `active = false` and staff/me returns `not_staff`.
8. Change a value by hand in SQL after a request is made, then approve. Expect `data_changed`.

## Before testing the manager flow
A manager_admin row must exist. It is inserted by SQL only, with a Sproperty or Singhaestate address, and the user must sign in once so `user_id` is bound.

## Manager Admin account added
- `it.trainee@singhaestate.co.th` with role `manager_admin` (SQL insert, staging only)
- Also add to group `SPD Space Desk Staff` in the Sproperty tenant, then sign in once so `user_id` is bound.
