-- =====================================================================
-- Seed: Price List 2026 and areas (from the demo file, default values)
-- Run on spd-staging AFTER 0004. Safe to re-run (upserts).
-- Source: spd-space-desk-demo_5.html (DEFAULT_AREAS, CAT_OF)
-- =====================================================================

-- 1) the price list year, published so members can book against it
insert into public.price_lists (year, status, published_at)
values (2026, 'published', now())
on conflict (year) do update set status = 'published', published_at = coalesce(public.price_lists.published_at, now());

-- 2) areas
insert into public.areas (id, name, floor, sqm, category, active) values
  ('sqa-indoor', 'Square A (Indoor)', 'G', 246, 'primary', true),
  ('sqa-a', 'Square A - A', 'G', 108, 'primary', true),
  ('sqa-b', 'Square A - B', 'G', 138, 'primary', true),
  ('sqb-outdoor', 'Square B (Outdoor)', 'G', 546.9, 'primary', true),
  ('amphitheatre', 'Amphitheatre', '2', 220, 'primary', true),
  ('coworking', 'Co-Working Space', '3', 140, 'primary', true),
  ('workshop', 'Workshop Area (12 x 3 ม.)', '3', 36, 'primary', true),
  ('sqa01', 'Square A 01', 'G', 9, 'secondary', true),
  ('sqa02', 'Square A 02', 'G', 9, 'secondary', true),
  ('sqa03', 'Square A 03', 'G', 9, 'secondary', true),
  ('sqa04', 'Square A 04', 'G', 9, 'secondary', true),
  ('k101', 'K101 (Rest Area 1Fl.)', '1', 10, 'secondary', true),
  ('k201', 'K201 (Rest Area 2Fl.)', '2', 25, 'secondary', true),
  ('k202', 'K202 (ข้าง Amphitheatre)', '2', 15, 'secondary', true),
  ('k301', 'K301 (Rest Area 3Fl.)', '3', 22, 'secondary', true),
  ('outdoor01', 'Outdoor 01 (front of the coffee club)', 'G', 9, 'minor', true),
  ('outdoor02', 'Outdoor 02 (on the road, สำหรับรถ Truck)', 'G', 6, 'minor', true),
  ('outdoor03', 'Outdoor 03 (front of door MRT, สำหรับแจกใบปลิว)', 'G', 2, 'minor', true),
  ('v01', 'V01 (Vending Machine)', 'G', 4, 'vending', true),
  ('v02', 'V02 (Vending Machine)', '1', 4, 'vending', true),
  ('prod-dropoff', 'Drop Off + Lobby (27.14 x 12.40 ม.) [งานถ่ายทำ / Production]', 'G', 337, 'production', true),
  ('prod-sqa-indoor', 'Square A (Indoor) [งานถ่ายทำ / Production]', 'G', 246, 'production', true),
  ('prod-sqb-outdoor', 'Square B (Outdoor) [งานถ่ายทำ / Production]', 'G', 546.9, 'production', true),
  ('prod-amphitheatre', 'Amphitheatre [งานถ่ายทำ / Production]', '2', 220, 'production', true),
  ('prod-coworking', 'Co-Working Space [งานถ่ายทำ / Production]', '3', 140, 'production', true),
  ('prod-rooftop', 'Rooftop Jogging Track (Outdoor) [งานถ่ายทำ / Production]', '4', 0, 'production', true),
  ('prod-carpark', 'Car Park [งานถ่ายทำ / Production]', '1 ชั้น', 0, 'production', true),
  ('prod-allareas', 'All Areas [งานถ่ายทำ / Production]', '-', 0, 'production', true),
  ('prod-add-retail', 'Add Retail Surrounding [งานถ่ายทำ / Production]', '2 or 3', 0, 'production', true),
  ('prod-add-street', 'Add Building Surrounding Street [งานถ่ายทำ / Production]', 'G', 0, 'production', true),
  ('prod-add-coworking', 'Add Co-Working [งานถ่ายทำ / Production]', '3', 0, 'production', true),
  ('prod-add-rooftop', 'Add Rooftop Jogging Track [งานถ่ายทำ / Production]', '4', 0, 'production', true),
  ('prod-setup', 'Set Up [งานถ่ายทำ / Production]', '-', 0, 'production', true)
on conflict (id) do update set
  name = excluded.name, floor = excluded.floor, sqm = excluded.sqm,
  category = excluded.category, active = excluded.active;

-- 3) prices for 2026
insert into public.price_list_items
  (year, area_id, day_rate, half_day_rate, week_rate, month_rate, day_deposit, week_deposit) values
  (2026, 'sqa-indoor', 25000, 0, 125000, 0, 30000, 50000),
  (2026, 'sqa-a', 20000, 0, 100000, 0, 30000, 50000),
  (2026, 'sqa-b', 15000, 0, 75000, 0, 30000, 50000),
  (2026, 'sqb-outdoor', 10500, 0, 52500, 0, 30000, 50000),
  (2026, 'amphitheatre', 15000, 0, 75000, 0, 30000, 50000),
  (2026, 'coworking', 15000, 0, 75000, 0, 30000, 50000),
  (2026, 'workshop', 2500, 0, 12500, 0, 10000, 15000),
  (2026, 'sqa01', 5500, 0, 27500, 0, 10000, 10000),
  (2026, 'sqa02', 5500, 0, 27500, 0, 10000, 10000),
  (2026, 'sqa03', 5500, 0, 27500, 0, 10000, 10000),
  (2026, 'sqa04', 5500, 0, 27500, 0, 10000, 10000),
  (2026, 'k101', 4000, 0, 20000, 0, 10000, 10000),
  (2026, 'k201', 5500, 0, 27500, 0, 10000, 10000),
  (2026, 'k202', 5500, 0, 27500, 0, 10000, 10000),
  (2026, 'k301', 4000, 0, 20000, 0, 10000, 10000),
  (2026, 'outdoor01', 5500, 0, 27500, 0, 10000, 10000),
  (2026, 'outdoor02', 5500, 0, 27500, 0, 10000, 10000),
  (2026, 'outdoor03', 3000, 0, 15000, 0, 10000, 10000),
  (2026, 'v01', 267, 0, 1335, 8000, 10000, 10000),
  (2026, 'v02', 167, 0, 835, 5000, 10000, 10000),
  (2026, 'prod-dropoff', 65000, 32500, 325000, 0, 50000, 50000),
  (2026, 'prod-sqa-indoor', 65000, 32500, 325000, 0, 50000, 50000),
  (2026, 'prod-sqb-outdoor', 50000, 32500, 250000, 0, 50000, 50000),
  (2026, 'prod-amphitheatre', 55000, 32500, 275000, 0, 50000, 50000),
  (2026, 'prod-coworking', 30000, 20000, 150000, 0, 50000, 50000),
  (2026, 'prod-rooftop', 30000, 20000, 150000, 0, 50000, 50000),
  (2026, 'prod-carpark', 30000, 20000, 150000, 0, 50000, 50000),
  (2026, 'prod-allareas', 85000, 42500, 425000, 0, 50000, 50000),
  (2026, 'prod-add-retail', 5000, 5000, 25000, 0, 0, 0),
  (2026, 'prod-add-street', 5000, 5000, 25000, 0, 0, 0),
  (2026, 'prod-add-coworking', 5000, 5000, 25000, 0, 0, 0),
  (2026, 'prod-add-rooftop', 5000, 5000, 25000, 0, 0, 0),
  (2026, 'prod-setup', 25000, 25000, 125000, 0, 0, 0)
on conflict (year, area_id) do update set
  day_rate = excluded.day_rate, half_day_rate = excluded.half_day_rate,
  week_rate = excluded.week_rate, month_rate = excluded.month_rate,
  day_deposit = excluded.day_deposit, week_deposit = excluded.week_deposit;

-- 4) check: expect 33 areas and 33 price rows for 2026
select
  (select count(*) from public.areas) as areas,
  (select count(*) from public.price_list_items where year = 2026) as price_rows,
  (select status from public.price_lists where year = 2026) as price_list_status;
