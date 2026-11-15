# Serverless functions (3 total, Hobby limit is 12)

Shared code lives in `lib/` (not counted as functions). Endpoint logic lives in `lib/handlers/`.
Only three files under `api/` are functions. Each dispatches by `?action=`.

| Function | Actions |
|---|---|
| `api/system.js` | config, health, maintenance |
| `api/member.js` | register, request-otp, verify-otp |
| `api/staff.js` | me, admin-changes, admin-cancel, manager-list, manager-decide, marketing-members, marketing-review |

`vercel.json` rewrites keep the public URLs the browser already uses, for example
`/api/staff/me` → `/api/staff?action=me`. Frontend code does not change.

Adding a new endpoint: write it in `lib/handlers/<name>.js`, add one line to the `ROUTES` map of the
right dispatcher, and add a rewrite in `vercel.json` if a clean URL is needed.
