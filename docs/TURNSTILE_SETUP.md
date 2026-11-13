# Cloudflare Turnstile setup (staging first)

Two keys per widget:
- **Site Key** (public) → Vercel `TURNSTILE_SITE_KEY`
- **Secret Key** (private, Sensitive) → Vercel `TURNSTILE_SECRET_KEY`

Create one widget for staging and one for production. Never reuse keys across the two.

## 1. Create the widget
1. Cloudflare dashboard → **Turnstile** → **Add widget**
2. Widget name: `SPD Space Desk - Staging`
3. **Hostnames:** add the fixed staging domain that Vercel serves (see step 2), and `localhost` for local testing.
   Do not add the whole `*.vercel.app` domain.
4. Widget mode: **Managed**
5. Pre-clearance: off
6. Create, then copy the Site Key and Secret Key.

## 2. Use a fixed domain for staging
Preview URLs change with every deployment, so Turnstile cannot allow them reliably.
Vercel → Project `SPDSpaceDesk` → **Settings → Domains**: assign a stable domain to the staging branch, or use the project's production alias. Add that exact domain to the widget hostnames.

## 3. Set Vercel environment variables (Preview)
| Name | Value | Sensitive |
|---|---|---|
| `TURNSTILE_SITE_KEY` | Site Key | No |
| `TURNSTILE_SECRET_KEY` | Secret Key | **Yes** |

Then **Redeploy** the Preview. Environment changes only apply to new deployments.

## 4. Test
1. Open the staging domain. The sign-up and sign-in forms should show the Turnstile box.
2. Complete the challenge, then submit a sign-up. Expect the reference code.
3. Check `/api/config`: `turnstileSiteKey` should be filled, and `TURNSTILE_SECRET_KEY` must not appear.
4. Optional negative test: remove the widget token in the browser console and submit. Expect `captcha_failed`.

## 5. Production (later)
Repeat steps 1–3 with a new widget whose hostnames are the production domain only, and set the values on the **Production** environment in Vercel.

## Notes
- The server verifies every token with Cloudflare (`api/_lib/turnstile.js`). The browser check alone is not enough.
- Tokens are single-use. If a request fails, the page resets the widget automatically.
- Turnstile does not replace the 60-second OTP cooldown or the 5-attempt limit. Keep both.
