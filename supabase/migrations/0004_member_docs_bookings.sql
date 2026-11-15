-- =====================================================================
-- 0004: member documents and member booking requests (phase 2)
-- Run on spd-staging after review. Buckets are private.
-- =====================================================================

create table if not exists public.member_documents (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members(id) on delete cascade,
  kind        text not null check (kind in ('bank_copy','contract_doc')),
  path        text not null unique,
  filename    text not null,
  mime        text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  size_bytes  integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at  timestamptz not null default now()
);
create index if not exists member_documents_member_idx on public.member_documents (member_id, created_at desc);
alter table public.member_documents enable row level security;   -- server-only (service role)

-- private buckets for uploads
insert into storage.buckets (id, name, public) values ('member-docs', 'member-docs', false)
on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

-- bookings: members may only insert through the server, so no client policies are added
create index if not exists bookings_member_idx on public.bookings (member_id, created_at desc);
