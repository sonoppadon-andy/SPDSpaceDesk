-- =====================================================================
-- 0005: admin catalog (revenue codes, discounts, layouts, reference docs)
-- Run on spd-staging after 0004 and the seed. Buckets stay private.
-- =====================================================================

create table if not exists public.revenue_codes (
  key         text primary key,            -- deposit | fee | elec_flat | elec_meter
  code        text not null,
  name        text not null,
  pc          text not null,               -- profit centre
  description text,
  updated_at  timestamptz not null default now()
);
insert into public.revenue_codes (key, code, name, pc, description) values
  ('deposit',    'DPDE', 'เงินประกันค่าความเสียหาย', 'SPD_PZX', 'Deposit for area decoration fee'),
  ('fee',        'SEEV', 'รายได้ค่าบริการ',          'SPD_PZX', 'Service fee for event'),
  ('elec_flat',  'ELEF', 'ค่าไฟฟ้าเหมาจ่าย',         'SPD_PZX', 'Electricity income, flat rate'),
  ('elec_meter', 'ELEU', 'ค่าไฟฟ้าตามมิเตอร์',       'SPD_PZX', 'Electricity income, metered')
on conflict (key) do nothing;

create table if not exists public.discounts (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  type        text not null check (type in ('percent','amount')),
  value       numeric not null check (value > 0),
  scope       text not null default 'all' check (scope in ('all','category')),
  category    text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.area_layouts (
  area_id     text primary key references public.areas(id) on delete cascade,
  path        text not null,
  filename    text not null,
  mime        text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  updated_at  timestamptz not null default now()
);

create table if not exists public.reference_docs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  path        text not null unique,
  filename    text not null,
  mime        text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

insert into storage.buckets (id, name, public) values ('layouts', 'layouts', false)
on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('reference-docs', 'reference-docs', false)
on conflict (id) do nothing;

-- allow the two new request kinds and the staff/user kinds used by admins
alter table public.change_requests drop constraint if exists change_requests_kind_check;
alter table public.change_requests add constraint change_requests_kind_check
  check (kind in ('maintenance','staff_create','staff_update','user_suspend','user_restore',
                  'price_list_publish','layout_upload','revenue_code','discount','reference_doc'));

alter table public.revenue_codes enable row level security;
alter table public.discounts enable row level security;
alter table public.area_layouts enable row level security;
alter table public.reference_docs enable row level security;
