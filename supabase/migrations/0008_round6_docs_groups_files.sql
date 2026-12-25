-- =====================================================================
-- 0008: round 6
--  1) member documents: one kind per checklist item (+ "other")
--  2) bookings: one request can cover several areas (group_code links them)
--  3) booking_files: event layout / design files the member attaches to a request
-- Run on spd-staging first. Safe to run more than once.
-- =====================================================================

-- 1) document kinds
alter table public.member_documents drop constraint if exists member_documents_kind_check;
alter table public.member_documents add constraint member_documents_kind_check
  check (kind in ('bank_copy','contract_doc','id_card','house_reg','company_cert','poa','pp20','other'));

-- 2) booking groups (existing rows become a group of one)
alter table public.bookings add column if not exists group_code text;
update public.bookings set group_code = ref_code where group_code is null;
create index if not exists bookings_group_idx on public.bookings (group_code);

-- 3) event files attached to a booking group
create table if not exists public.booking_files (
  id          uuid primary key default gen_random_uuid(),
  group_code  text not null,
  member_id   uuid not null references public.members(id) on delete cascade,
  path        text not null unique,
  filename    text not null,
  mime        text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  size_bytes  integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at  timestamptz not null default now()
);
create index if not exists booking_files_group_idx on public.booking_files (group_code, created_at);
alter table public.booking_files enable row level security;   -- server-only (service role)

insert into storage.buckets (id, name, public) values ('booking-files', 'booking-files', false)
on conflict (id) do nothing;

-- 4) discounts: a free-text note per row (shown in the admin table)
alter table public.discounts add column if not exists note text;
