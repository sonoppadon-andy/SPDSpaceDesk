-- =====================================================================
-- SPD Space Desk — initial schema (DRAFT for review, do NOT run yet)
-- Target: spd-staging  (project id: nbximjczbyrjprsmijmp)
-- Rules: RLS on every table; only the server (service role) writes
--        sensitive tables; OTP stored as hash only.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- roles -------------------------------------------------
-- staff roles from the workflow doc. Members are NOT in this table.
create type staff_role as enum ('marketing','reviewer','executive','admin','manager_admin');

create table public.staff_roles (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null,                 -- auth.users.id (Azure AD linked)
  email        text not null unique,          -- must be @singhaestate.co.th
  role         staff_role not null,
  display_name text not null,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  created_by   uuid
);

-- helper: does the current JWT user hold a given active staff role?
create or replace function public.has_role(r staff_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff_roles s
    where s.user_id = auth.uid() and s.role = r and s.active
  );
$$;

-- ---------- members (ผู้เช่า) ------------------------------------
create table public.members (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid unique,                -- auth.users.id once approved
  ref_code        text not null unique,       -- รหัสอ้างอิง shown to member
  company_name    text not null,
  address         text not null,
  phone           text not null,
  email           text not null,
  tax_id          text not null check (tax_id ~ '^[0-9]{13}$'),
  doc_checklist   jsonb not null default '{}'::jsonb,
  status          text not null default 'pending_marketing'
                  check (status in ('pending_marketing','needs_fix','approved','rejected','suspended')),
  review_note     text,                       -- marketing → member (visible to member)
  approved_at     timestamptz,
  created_at      timestamptz not null default now()
);

-- ---------- Price List (รายปี) -----------------------------------
create table public.price_lists (
  year          int primary key,
  status        text not null default 'draft' check (status in ('draft','published','archived')),
  created_at    timestamptz not null default now(),
  published_at  timestamptz
);

create table public.areas (
  id            text primary key,           -- e.g. 'sqa-indoor', 'v01'
  name          text not null,
  floor         text,
  sqm           numeric,
  category      text not null check (category in ('primary','secondary','minor','vending','production')),
  revenue_code  text,
  active        boolean not null default true
);

create table public.price_list_items (
  year          int not null references public.price_lists(year) on delete restrict,
  area_id       text not null references public.areas(id),
  day_rate      numeric not null default 0,
  half_day_rate numeric not null default 0,  -- production only
  week_rate     numeric not null default 0,
  month_rate    numeric not null default 0,  -- vending: billed monthly
  day_deposit   numeric not null default 0,
  week_deposit  numeric not null default 0,
  elec_note     text,
  primary key (year, area_id)
);

-- ---------- bookings (คำขอจอง) -----------------------------------
create table public.bookings (
  id               uuid primary key default gen_random_uuid(),
  ref_code         text not null unique,
  member_id        uuid not null references public.members(id) on delete restrict,
  event_name       text not null,
  area_id          text not null references public.areas(id),
  start_date       date not null,
  end_date         date not null,
  billing_mode     text not null check (billing_mode in ('day','week','month','half_day')),
  qty              int not null check (qty > 0),
  price_year       int not null references public.price_lists(year),  -- ปีของ Price List ที่ใช้
  quoted_rates     jsonb not null,             -- snapshot ของราคาที่เสนอ (ไม่เปลี่ยนตามภายหลัง)
  total_area_fee   numeric not null,           -- ex-VAT
  total_deposit    numeric not null,
  status           text not null default 'pending_marketing'
                   check (status in ('pending_marketing','pending_reviewer','pending_executive',
                                     'approved','rejected','returned')),
  created_at       timestamptz not null default now(),
  constraint date_order check (end_date >= start_date)
);

-- prevent double-booking: approved bookings may not overlap for the same area
create extension if not exists btree_gist;
alter table public.bookings add constraint no_overlap_approved
  exclude using gist (area_id with =, daterange(start_date, end_date, '[]') with &&)
  where (status = 'approved');

-- approval trail: fixed order marketing → reviewer → executive (no skipping)
create table public.booking_approvals (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings(id) on delete cascade,
  stage       staff_role not null check (stage in ('marketing','reviewer','executive')),
  decision    text not null check (decision in ('forward','approve','reject','return')),
  actor_user  uuid not null,
  actor_name  text not null,                  -- stamp: name
  decided_at  timestamptz not null default now(),  -- stamp: date/time
  comment     text,                           -- reviewer comment is internal (not shown to member)
  unique (booking_id, stage)
);

-- post-approval fulfilment
create table public.booking_fulfilment (
  booking_id          uuid primary key references public.bookings(id) on delete cascade,
  signed_quote_path   text,                   -- storage path
  signed_quote_at     timestamptz,
  invoice_no          text unique,
  invoice_exported_at timestamptz,
  payment_amount      numeric,
  payment_date        date,
  payment_proof_path  text,
  payment_submitted_at timestamptz,
  confirmed_at        timestamptz,
  confirmed_by        uuid,
  reminder_count      int not null default 0
);

-- ---------- audit log (ประวัติทุกการเปลี่ยนแปลง) -------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_user  uuid,
  action      text not null,
  entity      text not null,
  entity_id   text,
  before_data jsonb,
  after_data  jsonb,
  created_at  timestamptz not null default now()
);

-- ---------- change requests (Admin → Manager Admin) ---------------
create table public.change_requests (
  id            uuid primary key default gen_random_uuid(),
  requested_by  uuid not null,
  kind          text not null,                -- user / member / price_list / layout / revenue_code / discount / maintenance
  payload       jsonb not null,
  old_data      jsonb,
  status        text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by    uuid,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);

-- ---------- OTP (server-only, hashed) ----------------------------
create table public.member_otps (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  code_hash   text not null,                  -- HMAC of the code, never plain text
  expires_at  timestamptz not null,
  attempts    int not null default 0,
  used        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index on public.member_otps (email, created_at desc);

-- ---------- system settings (maintenance mode) -------------------
create table public.system_settings (
  key    text primary key,
  value  jsonb not null
);

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.staff_roles        enable row level security;
alter table public.members            enable row level security;
alter table public.price_lists        enable row level security;
alter table public.areas              enable row level security;
alter table public.price_list_items   enable row level security;
alter table public.bookings           enable row level security;
alter table public.booking_approvals  enable row level security;
alter table public.booking_fulfilment enable row level security;
alter table public.audit_log          enable row level security;
alter table public.change_requests    enable row level security;
alter table public.member_otps        enable row level security;
alter table public.system_settings    enable row level security;

-- default deny: no policy = no access for anon/authenticated.
-- Server uses the service role (bypasses RLS) for all writes.

-- members see only their own row
create policy member_self_read on public.members
  for select using (user_id = auth.uid());

-- members see only their own bookings
create policy member_own_bookings on public.bookings
  for select using (
    exists (select 1 from public.members m where m.id = bookings.member_id and m.user_id = auth.uid())
  );

-- staff read rules (approval-stage visibility is enforced in the API layer)
create policy marketing_read_bookings on public.bookings
  for select using (has_role('marketing') or has_role('reviewer') or has_role('executive') or has_role('manager_admin'));

create policy staff_read_areas on public.areas
  for select using (auth.uid() is not null);

create policy staff_read_price on public.price_list_items
  for select using (auth.uid() is not null);

create policy self_read_roles on public.staff_roles
  for select using (user_id = auth.uid() or has_role('manager_admin'));

-- no policy for: member_otps, audit_log, change_requests writes,
-- system_settings writes, booking_approvals (read via API only).
-- This is intentional: sensitive tables are accessed only by the server.

-- =====================================================================
-- Storage (create in dashboard or via API, keep buckets PRIVATE)
--   bucket: member-docs       (private)
--   bucket: layouts           (private)
--   bucket: payment-proofs    (private)
-- =====================================================================
