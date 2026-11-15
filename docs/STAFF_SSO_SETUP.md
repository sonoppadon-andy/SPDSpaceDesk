# Staff sign-in with Azure AD (Supabase Azure provider)

Goal: staff sign in with their company Microsoft account. Only people listed in
`staff_roles` get in. First bootstrap admin: `noppadon.s@singhaestate.co.th` (role `admin`).

## A. Microsoft Entra ID (Azure AD) — by IT / you
1. Entra admin center → **App registrations → New registration**
   - Name: `SPD Space Desk - Staff`
   - Supported account types: **Single tenant** (this organisation only)
   - Redirect URI (Web): `https://nbximjczbyrjprsmijmp.supabase.co/auth/v1/callback`
2. **Certificates & secrets → New client secret.** Copy the value once and paste it into Supabase only. Do not send it in chat. Note the expiry date.
3. **API permissions:** Microsoft Graph, delegated: `openid`, `email`, `profile`, `User.Read`. Grant admin consent.
4. Note the **Application (client) ID** and **Directory (tenant) ID**.
5. **Enterprise applications → this app → Properties → User assignment required = Yes.** Then **Users and groups** → add `noppadon.s@singhaestate.co.th`. Only assigned users can sign in.

## B. Supabase (spd-staging)
1. **Authentication → Sign In / Providers → Azure (Microsoft)**: enable it.
   - Azure Client ID: from step A4
   - Azure Secret: from step A2
   - Azure Tenant URL: `https://login.microsoftonline.com/<tenant-id>/v2.0`
2. **Authentication → URL Configuration → Redirect URLs:** add the staff page URL on the Preview domain, for example `https://<preview-domain>/`. Do not use `*`.
3. **Sign-ups:** with "Allow new users to sign up" off, the first Azure login may be rejected. Test this on staging. If it is blocked, turn sign-ups on only for the bootstrap test, then turn it off again. Record what you did.
4. Run `supabase/migrations/0002_staff_sso.sql` in the SQL editor.

## C. Test on staging
1. Sign in with `noppadon.s@singhaestate.co.th` through Microsoft → the app calls `GET /api/staff/me` → expect `{ role: "admin" }`.
2. Sign in with a company account that is **not** in `staff_roles` → expect 403 `not_staff`.
3. Sign in with a member account (OTP) and call `/api/staff/me` → expect 403 `not_sso_session`.
4. Check in SQL that `staff_roles.user_id` is now filled for the admin row.

Verify query:
```sql
select email, role, active, user_id is not null as bound
from public.staff_roles order by email;
```
