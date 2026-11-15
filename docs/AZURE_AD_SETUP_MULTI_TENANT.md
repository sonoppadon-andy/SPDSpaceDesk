# Azure AD setup: Sproperty as home tenant, Singhaestate users as Guests

Decision: the Staff sign-in app lives in the **Sproperty.co.th** tenant (home tenant).
Singhaestate.co.th users are invited as **B2B Guest** users. Supabase keeps the Azure provider (path 1).

Important split:
- **Staff sign-in app (Supabase Azure provider)** → Sproperty tenant (this document, sections A and B).
- **Mail app (Graph sendMail for OTP)** → must stay in the **Singhaestate** tenant, because the mailbox `s.noreply@singhaestate.co.th` lives there. Do not move it. See section C.

Never paste client secrets into chat.

---

## A. Sproperty tenant: Staff sign-in app

### A1. Check the tenant
Entra admin center (signed in to the Sproperty tenant) → **Overview**. Copy:
- **Tenant ID** (Directory ID)

### A2. Register the app
**Entra ID → App registrations → New registration**
- Name: `SPD Space Desk - Staff`
- Supported account types: **Accounts in this organizational directory only (Sproperty only, Single tenant)**
  Guests from Singhaestate sign in to this tenant as guests, so single tenant is correct.
- Redirect URI: platform **Web**
  `https://nbximjczbyrjprsmijmp.supabase.co/auth/v1/callback`
- Register

Copy from the Overview page:
- **Application (client) ID**
- **Directory (tenant) ID** (same as A1)

### A3. Client secret
**Certificates & secrets → New client secret**
- Expiry 12 or 24 months. Write the expiry date down.
- Copy the **Value** once and enter it only in Supabase (section B1).

### A4. API permissions
**API permissions → Add → Microsoft Graph → Delegated**
- `openid`, `email`, `profile`, `User.Read`
- **Grant admin consent for Sproperty** and confirm all show green.

### A5. Require assignment (access control)
**Entra ID → Enterprise applications → SPD Space Desk - Staff → Properties**
- **Assignment required? = Yes** → Save
This blocks anyone not explicitly assigned, including guests.

### A6. Optional, recommended: Conditional Access
**Entra ID → Security → Conditional Access → New policy**
- Users: the assigned staff group (or all users)
- Target resource: `SPD Space Desk - Staff`
- Grant: require multifactor authentication
This applies MFA to guests from Singhaestate as well.

---

## B. Supabase (spd-staging)

### B1. Replace the Azure provider settings
**Authentication → Sign In / Providers → Azure (Microsoft)**
- Client ID: Application (client) ID from A2
- Secret: value from A3
- **Azure Tenant URL:** `https://login.microsoftonline.com/d9761e63-65f5-489e-a804-066f3b248054/v2.0` (Sproperty Tenant ID)
- Save

Replace the old Singhaestate values, do not add a second provider.

### B2. Redirect URLs
Unchanged: `https://spd-spacedesk.vercel.app/` (and `http://localhost:3000/` for local tests only).

### B3. Sign-ups
Keep "Allow new users to sign up" off. The first Microsoft login may be rejected. If so, enable it for the bootstrap test only, then switch it off again and record the change.

---

## C. Mail app (stays in Singhaestate tenant)

Only change if the mailbox is moved. Current setup is unchanged:
- Tenant: **Singhaestate**
- App: `SPD Space Desk - Mail`
- Permission: `Mail.Send` (Application) with Exchange Application Access Policy limited to `s.noreply@singhaestate.co.th`
- Vercel: `MS_TENANT_ID` = **Singhaestate** tenant ID (not Sproperty)

---

## D. Invite Singhaestate users as Guests (Sproperty tenant)

### D1. Allow external guests (Sproperty IT)
**Entra ID → External Identities → External collaboration settings**
- Guest invite settings: allow admins and the guest inviter role to invite (or as your policy requires)
- Collaboration restrictions: allow invitations to `singhaestate.co.th` (or allow all, if your policy permits)

### D2. Cross-tenant access (both IT teams)
- **Sproperty tenant → External Identities → Cross-tenant access settings → Inbound**: allow B2B collaboration from `singhaestate.co.th` for the users or groups that need access (not the whole tenant unless required).
- **Singhaestate tenant → Cross-tenant access settings → Outbound**: allow access to the Sproperty tenant for the same users. Singhaestate IT must do this, otherwise the sign-in is blocked on their side.

### D3. Invite the users
**Entra ID → Users → New user → Invite external user**
- Email: the Singhaestate address, for example `noppadon.s@singhaestate.co.th`
- Send invitation. The user accepts with their Singhaestate account.
- Repeat for every staff member who needs access.

### D4. Assign the guests to the app
**Enterprise applications → SPD Space Desk - Staff → Users and groups → Add user/group**
- Add `noppadon.s@singhaestate.co.th` (guest, role admin in `staff_roles`)
- Add Sproperty staff and other guests as needed

---

## E. Test (staging)
1. Sign in with `noppadon.s@singhaestate.co.th` through **Sign in with Microsoft** on `https://spd-spacedesk.vercel.app/`. Microsoft should show the Sproperty directory as the sign-in target. Expect a successful sign-in.
2. Sign in with a Singhaestate account that is **not** assigned → expect access denied from Microsoft.
3. A member OTP session calling `/api/staff/me` → expect `not_sso_session`.
4. Check the email claim:
   - In Supabase → Authentication → Users, open the new user and check the email. For guests the email should be the real Singhaestate address.
   - If it shows something like `noppadon.s_singhaestate.co.th#EXT#@sproperty...`, the staff lookup by email will not match. Tell me, and I will add a mapping before go-live.
5. SQL check:
```sql
select email, role, active, user_id is not null as bound
from public.staff_roles order by email;
```

---

## F. Code and database changes needed after setup (not done yet)
These are required once the setup above works. Do not deploy before they are made.
1. Migration `0003`: allow `@sproperty.co.th` in `staff_roles` (the `staff_email_domain` constraint currently allows only `@singhaestate.co.th`). Keep Singhaestate addresses allowed.
2. `api/staff/me.js` and `api/_lib/staff.js`: the domain check must allow both domains, and the staff row must still match by email.
3. Store `tenant_id` (from the token `tid` claim) with each staff row, and reject a token whose `tid` does not match the Sproperty tenant ID.
4. Update `docs/STAFF_SSO_SETUP.md` and `.env.example` with the new tenant IDs (no secrets).

---

## G. What to send back (no secrets)
- Sproperty Tenant ID and the Application (client) ID of the Staff app
- Confirmation that admin consent is granted, and that Assignment required is Yes
- Whether Singhaestate IT completed the outbound cross-tenant setting (D2)
- Result of each test in section E, and the email shown for the guest user in Supabase

---

## H. Update: Singhaestate admins and approvers as Members (Multi-tenant organization)

Use this section instead of section D for users who are already in Singhaestate.
Those users are added to the Sproperty tenant as **Members** through a Multi-tenant organization (MTO), not as Guests.

Do not invite the same person as a Guest as well. Remove any duplicate guest object before testing.

### H1. Confirm the MTO
- Both tenants are in the same MTO, and each tenant's IT has accepted the join.
- Sproperty Entra → Users → open a Singhaestate user → **User type** should show Member (not Guest).

### H2. Assign users to the app
- Enterprise applications → SPD Space Desk - Staff → Users and groups
- Prefer a group, for example `SPD Staff`, and add the users to it. Add roles per person in `staff_roles`, not in Entra.

### H3. Confirm which tenant issues the token (required before go-live)
Do not assume the token issuer. Check it in the sign-in log:
- Sproperty Entra → Monitoring & health → Sign-in logs
- Find the test sign-in for the staff app
- Compare **Home tenant ID**, **Resource tenant ID** and the token issuer

Then choose one:
- **Resource tenant = Sproperty**, the token comes from Sproperty: keep the Supabase Tenant URL as `https://login.microsoftonline.com/d9761e63-65f5-489e-a804-066f3b248054/v2.0`.
- **Token issued by the Singhaestate home tenant**: the Supabase Tenant URL for the Sproperty tenant will fail to validate the token. Stop and tell me before changing anything. The fix depends on whether the app must become multi-tenant, which changes the design decided earlier.

Never paste a token, an ID token, or a secret into chat. The sign-in log fields are enough.

### H4. Test
1. Sign in with a Singhaestate admin account → `/api/staff/me` should return the role.
2. A Singhaestate user who is not in the group → Microsoft should deny access.
3. Confirm that `email` in Supabase Users is the Singhaestate address.

---

## I. Troubleshooting: 404 at authorize (Tenant URL path doubled)

Symptom: the browser goes to
`https://login.microsoftonline.com/<tenant>/v2.0/oauth2/v2.0/authorize?client_id=...` and shows HTTP 404.
The path contains `v2.0` twice, because the Supabase Tenant URL already ends with `/v2.0` and the provider appends `/oauth2/v2.0/authorize` again.

Fix: set the Supabase **Azure Tenant URL** to the tenant base only, without `/v2.0`:
`https://login.microsoftonline.com/d9761e63-65f5-489e-a804-066f3b248054`

Test before saving (open in a browser):
- `https://login.microsoftonline.com/d9761e63-65f5-489e-a804-066f3b248054/v2.0/.well-known/openid-configuration`
  This must return JSON. If it returns 404, the tenant ID is wrong, so check Overview of the Sproperty tenant again.

Then confirm the app exists in that tenant: the Overview of **SPD Space Desk - Staff** must show the same Directory (tenant) ID, and Application (client) ID `6382ee95-5f55-4cfc-b23a-57e252bab0b0`.

---

## J. Troubleshooting: "Need admin approval" after sign in

Meaning: the sign-in endpoint now works, but the app has no admin consent in the Sproperty tenant. A user cannot grant these permissions for the tenant.

Fix (done by a Sproperty admin, not by the end user):
1. Entra (Sproperty) → **App registrations → SPD Space Desk - Staff → API permissions**
2. Confirm the four Microsoft Graph delegated permissions are listed: `openid`, `email`, `profile`, `User.Read`
3. Click **Grant admin consent for Sproperty** and confirm. Each row must show a green check with "Granted for ...".
4. Retry sign in with the Singhaestate account.

If the button is greyed out, the signed-in account is not an admin. Use a Sproperty admin account for this step only, and do not share passwords.
