-- =====================================================================
-- 0002: staff sign-in via Azure AD (Supabase Azure provider)
-- Staff rows are pre-created by an admin (email is the key). user_id is
-- bound on the first successful SSO login (see api/staff/me.js).
-- Run on spd-staging after review.
-- =====================================================================

-- 1) user_id is empty until the person signs in for the first time
alter table public.staff_roles alter column user_id drop not null;

-- 2) only company addresses can be staff
alter table public.staff_roles
  add constraint staff_email_domain check (email like '%@singhaestate.co.th');

-- 3) email must be unique and lower-case so lookups are exact
create unique index if not exists staff_roles_email_lower on public.staff_roles (lower(email));
alter table public.staff_roles
  add constraint staff_email_lower check (email = lower(email));

-- 4) bootstrap admin (manager_admin is only created by hand, never via UI)
insert into public.staff_roles (email, role, display_name, active)
values ('noppadon.s@singhaestate.co.th', 'admin', 'noppadon.s', true)
on conflict (email) do nothing;

-- 5) staff_roles stays readable only by the owner and manager_admin (already in 0001).
--    Writes are server-only (service role). No insert/update policy for clients.
