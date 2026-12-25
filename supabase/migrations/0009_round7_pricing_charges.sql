-- =====================================================================
-- 0009: round 7
--  1) bookings: the price-list fee at quote time (to flag offers below the price list)
--     and a flag for areas that marketing added to a customer's request
--  2) booking_charges: electricity and other service charges per request (group_code), ex-VAT
--  3) booking_files: purpose ('layout' = customer's event files, 'price_approval' = marketing's
--     document supporting a price below the price list) and the staff name who attached it
-- Run on spd-staging first. Safe to run more than once.
-- =====================================================================

-- 1) bookings
alter table public.bookings add column if not exists list_area_fee numeric;
update public.bookings set list_area_fee = total_area_fee where list_area_fee is null;
alter table public.bookings add column if not exists added_by_marketing boolean not null default false;

-- 2) extra charges per request
create table if not exists public.booking_charges (
  id               uuid primary key default gen_random_uuid(),
  group_code       text not null,
  kind             text not null check (kind in ('electricity','other')),
  label            text not null,
  billing          text not null default 'fixed' check (billing in ('flat','meter','fixed')),
  amount           numeric not null check (amount >= 0),
  created_by       uuid,
  created_by_name  text,
  created_at       timestamptz not null default now()
);
create index if not exists booking_charges_group_idx on public.booking_charges (group_code);
alter table public.booking_charges enable row level security;   -- server-only (service role)

-- 3) booking files: purpose + who attached it (staff)
alter table public.booking_files add column if not exists purpose text not null default 'layout';
alter table public.booking_files drop constraint if exists booking_files_purpose_check;
alter table public.booking_files add constraint booking_files_purpose_check check (purpose in ('layout','price_approval'));
alter table public.booking_files add column if not exists uploaded_by_name text;
