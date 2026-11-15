-- =====================================================================
-- 0007: member status history (one row per status change)
-- Run on spd-staging after 0006. Server-only (RLS on, no client policies).
-- The history is filled from now on by the server, and back-filled once from audit_log.
-- =====================================================================

create table if not exists public.member_status_history (
  id           bigint generated always as identity primary key,
  member_id    uuid not null references public.members(id) on delete cascade,
  from_status  text,
  to_status    text not null,
  action       text not null,            -- submit | approve | return | reject | resubmit | suspend | restore
  actor_user   uuid,
  actor_name   text,
  note         text,
  created_at   timestamptz not null default now()
);
create index if not exists member_status_history_member_idx on public.member_status_history (member_id, created_at);
alter table public.member_status_history enable row level security;

-- back-fill from the existing audit trail (only rows not already present)
insert into public.member_status_history (member_id, from_status, to_status, action, actor_user, note, created_at)
select
  a.entity_id::uuid,
  a.before_data->>'status',
  case a.action
    when 'member_approve'  then 'approved'
    when 'member_return'   then 'needs_fix'
    when 'member_reject'   then 'rejected'
    when 'member_resubmit' then 'pending_marketing'
  end,
  case a.action
    when 'member_approve'  then 'approve'
    when 'member_return'   then 'return'
    when 'member_reject'   then 'reject'
    when 'member_resubmit' then 'resubmit'
  end,
  a.actor_user,
  a.after_data->>'note',
  a.created_at
from public.audit_log a
where a.entity = 'members'
  and a.action in ('member_approve','member_return','member_reject','member_resubmit')
  and not exists (
    select 1 from public.member_status_history h
    where h.member_id = a.entity_id::uuid and h.created_at = a.created_at
  );

-- verify
select action, count(*) from public.member_status_history group by action order by action;
