# Staff sign-in accounts are created on approval

When a manager approves a `staff_create` request:
1. `staff_roles` gets the new row (email, role, display name, active = true).
2. The server creates the Supabase Auth user with the Admin API (`email_confirm = true`), or reuses an existing user with that e-mail.
3. `staff_roles.user_id` is set to that user, so the first Microsoft sign-in matches it.

Sign-up can stay disabled. Nothing needs to be turned on per person.

Check on staging after the first approval:
- The new user appears in Authentication → Users.
- The person signs in with Microsoft and `/api/staff/me` returns their role.
- If the Microsoft sign-in creates a second user instead of linking, sign-in fails with `identity_mismatch`. Report it: linking settings in Supabase Auth must allow linking by e-mail.
