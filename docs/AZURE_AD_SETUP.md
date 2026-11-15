# Azure AD (Microsoft Entra ID) setup — full checklist

Two separate app registrations:
- **A. SPD Space Desk - Staff** → Supabase Azure provider (staff sign-in)
- **B. SPD Space Desk - Mail** → Microsoft Graph sendMail (OTP and notification e-mails)

Never paste client secrets into chat. Store them in Supabase (A) or Vercel (B) only.
Record the expiry date of each secret.

---

## A. Staff sign-in app

### A1. Register the app
Entra admin center → **Entra ID → App registrations → New registration**
- Name: `SPD Space Desk - Staff`
- Supported account types: **Accounts in this organizational directory only (Single tenant)**
- Redirect URI: platform **Web**, value:
  `https://nbximjczbyrjprsmijmp.supabase.co/auth/v1/callback`
- Register

Copy from the Overview page:
- **Application (client) ID**
- **Directory (tenant) ID**

### A2. Create a client secret
**Certificates & secrets → Client secrets → New client secret**
- Description: `supabase-staging`, expiry 12 or 24 months
- Copy the **Value** immediately and enter it only in Supabase (step B2)

### A3. API permissions
**API permissions → Add a permission → Microsoft Graph → Delegated permissions**
- Add: `openid`, `email`, `profile`, `User.Read`
- Click **Grant admin consent for <organisation>** and confirm the status shows green

### A4. Restrict sign-in to assigned users
**Entra ID → Enterprise applications → SPD Space Desk - Staff**
- **Properties → Assignment required? = Yes** → Save
- **Users and groups → Add user/group** → add:
  - `noppadon.s@singhaestate.co.th` (admin)
  - marketing staff accounts (when ready)
- Users not assigned cannot sign in, even if they have a Microsoft account

---

## B. Supabase side (spd-staging)

### B1. Enable the Azure provider
Supabase → project `spd-staging` → **Authentication → Sign In / Providers → Azure (Microsoft)**
- Enable: on
- Azure Client ID: from A1
- Azure Secret: from A2
- Azure Tenant URL: `https://login.microsoftonline.com/<Directory (tenant) ID>/v2.0`
- Save

### B2. Redirect URLs
**Authentication → URL Configuration → Redirect URLs** add:
- `https://spd-spacedesk.vercel.app/`
- `http://localhost:3000/` (only if testing locally)

Do not add `*`.

### B3. Sign-ups
With "Allow new users to sign up" off, the first Microsoft login may be rejected. Test on staging.
If blocked, turn sign-ups on for the bootstrap test only, then turn it off and record the change.

### B4. Database
Run `supabase/migrations/0002_staff_sso.sql` if it has not been run yet.

---

## C. Mail app (Graph sendMail for OTP)

This app sends mail. Its scope must be limited to one mailbox.

### C1. Register the app
Entra admin center → **App registrations → New registration**
- Name: `SPD Space Desk - Mail`
- Single tenant
- Redirect URI: none
- Register, then copy **Application (client) ID** and **Directory (tenant) ID**

### C2. Client secret
**Certificates & secrets → New client secret** (expiry 12 or 24 months)
Copy the value into Vercel as `MS_CLIENT_SECRET` (Sensitive). Do not send it in chat.

### C3. Permission
**API permissions → Add → Microsoft Graph → Application permissions → `Mail.Send`**
Then **Grant admin consent**.

### C4. Limit the app to one mailbox (required)
Application `Mail.Send` alone can send from any mailbox. Limit it with an Exchange Application Access Policy:

1. Create a mail-enabled security group that contains only `s.noreply@singhaestate.co.th`
   (Exchange admin center → Groups → Mail-enabled security group). Example name: `SPD-Mail-Sender-Scope`
2. Run in Exchange Online PowerShell:
```powershell
Connect-ExchangeOnline
New-ApplicationAccessPolicy -AppId "<MS_CLIENT_ID>" `
  -PolicyScopeGroupId "SPD-Mail-Sender-Scope@singhaestate.co.th" `
  -AccessRight RestrictAccess `
  -Description "SPD OTP mail only"

Test-ApplicationAccessPolicy -Identity "s.noreply@singhaestate.co.th" -AppId "<MS_CLIENT_ID>"
# AccessCheckResult must be Granted for s.noreply, and Denied for any other mailbox
```
Policy changes can take up to about 60 minutes to apply.

### C5. Vercel variables
| Name | Value | Sensitive |
|---|---|---|
| `MS_TENANT_ID` | Mail app tenant ID | No |
| `MS_CLIENT_ID` | Mail app client ID | No |
| `MS_CLIENT_SECRET` | Mail app secret value | **Yes** |
| `MAIL_SENDER` | `s.noreply@singhaestate.co.th` | No |

---

## D. Test checklist (staging)
1. Open `https://spd-spacedesk.vercel.app/`, click **Sign in with Microsoft** with `noppadon.s@singhaestate.co.th` → expect role `admin` on screen
2. Sign in with an account not in `staff_roles` → expect `not_staff`
3. Member OTP session calling `/api/staff/me` → expect `not_sso_session`
4. SQL check:
```sql
select email, role, active, user_id is not null as bound
from public.staff_roles order by email;
```
5. Mail: sign up with a test address → the reference-code e-mail arrives from `s.noreply@singhaestate.co.th`, not in spam
6. Policy: Test-ApplicationAccessPolicy shows Denied for a mailbox outside the group

## E. What to send back (no secrets)
- Screenshot or text of the Azure "Overview" pages showing Application (client) ID and Directory (tenant) ID (IDs are not secrets)
- Whether admin consent is granted for both apps
- Result of each test in section D
