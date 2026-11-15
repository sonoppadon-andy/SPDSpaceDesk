-- =====================================================================
-- 0006: allow @sproperty.co.th staff accounts in staff_roles
-- Run on spd-staging after 0005. Safe to re-run.
-- Code change (domain checks in api/staff and lib/changes.js) is a separate step.
-- =====================================================================

-- replace the single-domain rule with a two-domain rule
alter table public.staff_roles drop constraint if exists staff_email_domain;
alter table public.staff_roles add constraint staff_email_domain
  check (email like '%@singhaestate.co.th' or email like '%@sproperty.co.th');

-- email stays lower-case and unique (already set in 0002)
-- (no change needed for staff_email_lower and staff_roles_email_lower)

-- verify: expect the new constraint and no rows that break it
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.staff_roles'::regclass and conname like 'staff_email%';

select email, role, active, user_id is not null as bound
from public.staff_roles order by email;
