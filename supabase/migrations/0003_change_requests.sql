-- =====================================================================
-- 0003: Phase 1 change requests (admin proposes, manager_admin decides)
-- Run on spd-staging after review. Does not touch RLS: change_requests
-- stays server-only (service role).
-- =====================================================================

alter table public.change_requests
  add column if not exists requester_email text,
  add column if not exists requester_role  staff_role,
  add column if not exists decided_by_email text,
  add column if not exists decided_note    text,
  add column if not exists applied_at      timestamptz,
  add column if not exists reason          text;

alter table public.change_requests drop constraint if exists change_requests_status_check;
alter table public.change_requests add constraint change_requests_status_check
  check (status in ('pending','approved','rejected','cancelled','failed'));

alter table public.change_requests drop constraint if exists change_requests_kind_check;
alter table public.change_requests add constraint change_requests_kind_check
  check (kind in ('maintenance','staff_create','user_suspend',
                  'price_list_publish','layout_upload','revenue_code','discount','reference_doc'));

create index if not exists change_requests_status_idx on public.change_requests (status, created_at desc);
create index if not exists change_requests_requester_idx on public.change_requests (requested_by, created_at desc);

-- maintenance switch: off by default
insert into public.system_settings (key, value)
values ('maintenance', '{"enabled": false, "message_th": "", "message_en": ""}'::jsonb)
on conflict (key) do nothing;
