Member sign-in flow (email + OTP)

1. Browser: POST /api/auth/member/request-otp  { email, turnstileToken }
2. Server verifies Turnstile, checks member is approved, stores HMAC of OTP, sends mail from s.noreply@singhaestate.co.th
3. Browser: POST /api/auth/member/verify-otp  { email, code }
4. Server checks code (max 5 attempts, 5-minute TTL, single use) and returns token_hash
5. Browser: supabase.auth.verifyOtp({ token_hash, type: "magiclink" }) to start the session
