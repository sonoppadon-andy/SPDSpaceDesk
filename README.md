# SPD Space Desk

ระบบเช่าพื้นที่โปรโมชั่น Singha Complex

- Frontend: `public/` (static, served by Vercel)
- Backend: `api/` (Vercel Serverless Functions)
- Database & Auth: Supabase project `spd-staging` (`nbximjczbyrjprsmijmp`)
- Email: Microsoft Graph via Exchange Online, sender `s.noreply@singhaestate.co.th`
- Hosting: Vercel team `sonoppadon-andys-projects`
- Repo: `sonoppadon-andy/SPDSpaceDesk`

## Branch and deploy flow
1. Create a feature branch and open a Pull Request into `main`.
2. CI runs `npm run check` and a secret scan.
3. Vercel creates a Preview deployment (uses staging Supabase).
4. After review and merge, Production deploys (use production Supabase only after it is set up).

## Setup checklist
- [ ] Supabase: sign-up disabled, Turnstile enabled in Attack Protection, SMTP set to Exchange
- [ ] Supabase: run `supabase/migrations/0001_init.sql` (done on staging)
- [ ] Supabase: create private buckets `member-docs`, `layouts`, `payment-proofs`
- [ ] Supabase: seed Price List 2026 (pending)
- [ ] Azure: App for Graph Mail.Send, Exchange Application Access Policy limited to `s.noreply@singhaestate.co.th`
- [ ] Azure: App for Entra ID SSO (staff), redirect URIs for Preview and Production
- [ ] Cloudflare: Turnstile widgets (staging and production, separate keys)
- [ ] Vercel: environment variables for Preview and Production (names in `.env.example`)
- [ ] DNS: SPF, DKIM, DMARC confirmed for `singhaestate.co.th` (verified: not spam)

## Local development
```bash
npm install
cp .env.example .env.local   # fill values locally; never commit
npx vercel dev
```

## Security rules
- Never commit `.env*` files, service role keys, Secret keys or passwords.
- Only `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `TURNSTILE_SITE_KEY` may reach the browser.
- OTP is HMAC-hashed, expires in 5 minutes, allows 5 attempts and is single use.
- No public sign-up. Member accounts are created by the server after marketing approval.

## Not yet ported
The full application UI (from `spd-space-desk-demo_5-adjusted.html`) is not yet ported. Current `public/index.html` only shows the member OTP flow. Staff SSO, booking flows, and admin change requests come next.
