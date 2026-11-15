// Supabase Auth users for staff, created by the server (Admin API) when a staff request is approved.
// This lets the first Microsoft sign-in find an existing user while sign-up stays disabled.

export async function findAuthUserByEmail(db, email) {
  const target = String(email || "").toLowerCase();
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) return null;
    const hit = data.users.find((u) => (u.email || "").toLowerCase() === target);
    if (hit) return hit;
  }
  return null;
}

export async function ensureStaffAuthUser(db, email) {
  const existing = await findAuthUserByEmail(db, email);
  if (existing) return existing;
  const { data, error } = await db.auth.admin.createUser({
    email: String(email).toLowerCase(),
    email_confirm: true,
    app_metadata: { account: "staff" },
  });
  if (error || !data?.user) throw new Error("auth_user_create_failed: " + (error?.message || "unknown"));
  return data.user;
}
