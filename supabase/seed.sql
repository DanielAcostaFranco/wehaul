-- Local development data. Loaded by 'npm run db:reset' (never by production).
-- The demo data shows every trip state at once, so the one-active-trip rule is
-- paused while it loads and turned back on at the end.
alter table trips disable trigger trips_one_active_per_account;

-- WeHaul sample data for local development and edge-case testing.
-- Demo accounts use the password: Demo1234!
-- This seed is intentionally generous so each major workflow state can be tested.

insert into users (id, full_name, email, password_hash, role, phone, is_active)
values
  ('00000000-0000-0000-0000-000000000001', 'Demo Customer', 'customer@wehaul.demo', '$2b$10$iE/pW5rmIM4csSneY.A0UeCEYfIS.7mnN24Ndmb2mFitLa26Fro2C', 'customer', '208-555-0101', true),
  ('00000000-0000-0000-0000-000000000002', 'Driver 1', 'driver1@wehaul.demo', '$2b$10$iE/pW5rmIM4csSneY.A0UeCEYfIS.7mnN24Ndmb2mFitLa26Fro2C', 'driver', '208-555-0102', true),
  ('00000000-0000-0000-0000-000000000003', 'Inactive Customer', 'inactive@wehaul.demo', '$2b$10$iE/pW5rmIM4csSneY.A0UeCEYfIS.7mnN24Ndmb2mFitLa26Fro2C', 'customer', '208-555-0103', false),
  ('00000000-0000-0000-0000-000000000004', 'Driver 3 - No Vehicle', 'driver3@wehaul.demo', '$2b$10$iE/pW5rmIM4csSneY.A0UeCEYfIS.7mnN24Ndmb2mFitLa26Fro2C', 'driver', '208-555-0104', true),
  ('00000000-0000-0000-0000-000000000005', 'Driver 2', 'driver2@wehaul.demo', '$2b$10$iE/pW5rmIM4csSneY.A0UeCEYfIS.7mnN24Ndmb2mFitLa26Fro2C', 'driver', '208-555-0105', true)
on conflict (id) do update set
  full_name = excluded.full_name,
  email = excluded.email,
  password_hash = excluded.password_hash,
  role = excluded.role,
  phone = excluded.phone,
  is_active = excluded.is_active;

-- One active driver owns one vehicle of every supported type.
insert into vehicles (id, driver_id, type, make_model, description, is_active)
values
  ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000002', 'standard_pickup', '2018 Ford F-150', 'Open truck bed for furniture and appliances', true),
  ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000002', 'small_cargo_suv', '2020 Toyota 4Runner', 'Enclosed cargo area for smaller furniture and boxes', true),
  ('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000002', 'van_trailer', '2021 Ford Transit with trailer', 'Large enclosed cargo capacity for bulky items', true),
  ('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000005', 'standard_pickup', '2019 Chevrolet Silverado', 'Backup driver vehicle', true),
  ('00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000000005', 'small_cargo_suv', '2017 Honda Pilot', 'Inactive backup vehicle', false)
on conflict (id) do nothing;

-- Requested trip: no driver assigned yet and payment is still pending.
insert into trips (
  id, customer_id, vehicle_type, pickup_address, dropoff_address,
  distance_miles, estimated_duration_minutes, estimated_price, total_price,
  status, payment_status
)
values (
  '00000000-0000-0000-0000-000000000100',
  '00000000-0000-0000-0000-000000000001',
  'standard_pickup', '123 S 2nd E, Rexburg, ID', '456 W 7th S, Rexburg, ID',
  4.80, 14, 28.50, null, 'requested', 'pending'
)
on conflict (id) do nothing;

-- Accepted trip: tests driver assignment and paid simulated checkout.
insert into trips (
  id, customer_id, driver_id, vehicle_id, vehicle_type,
  pickup_address, dropoff_address, distance_miles, estimated_duration_minutes,
  estimated_price, total_price, payment_status, payment_method, payment_reference,
  paid_at, status, accepted_at
)
values (
  '00000000-0000-0000-0000-000000000101',
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000010',
  'standard_pickup', '100 S 1st E, Rexburg, ID', '200 W 2nd S, Rexburg, ID',
  3.20, 10, 24.00, 24.00, 'paid', 'demo_card', 'DEMO-PAID-101', now(), 'accepted', now()
)
on conflict (id) do nothing;

-- En route trip: tests the middle of the driver workflow.
insert into trips (
  id, customer_id, driver_id, vehicle_id, vehicle_type,
  pickup_address, dropoff_address, distance_miles, estimated_duration_minutes,
  estimated_price, total_price, payment_status, payment_method, payment_reference,
  paid_at, status, accepted_at, en_route_at
)
values (
  '00000000-0000-0000-0000-000000000102',
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000011',
  'small_cargo_suv', '300 S 2nd E, Rexburg, ID', '400 W 3rd S, Rexburg, ID',
  2.10, 8, 19.00, 19.00, 'paid', 'demo_card', 'DEMO-PAID-102', now(), 'en_route', now(), now()
)
on conflict (id) do nothing;

-- Picked-up trip: tests the next status transition.
insert into trips (
  id, customer_id, driver_id, vehicle_id, vehicle_type,
  pickup_address, dropoff_address, distance_miles, estimated_duration_minutes,
  estimated_price, total_price, payment_status, payment_method, payment_reference,
  paid_at, status, accepted_at, en_route_at, picked_up_at
)
values (
  '00000000-0000-0000-0000-000000000103',
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000013',
  'standard_pickup', '500 S 4th E, Rexburg, ID', '600 W 5th S, Rexburg, ID',
  5.40, 17, 31.20, 31.20, 'paid', 'demo_card', 'DEMO-PAID-103', now(), 'picked_up', now(), now(), now()
)
on conflict (id) do nothing;

-- Delivered trip with a completed rating.
insert into trips (
  id, customer_id, driver_id, vehicle_id, vehicle_type,
  pickup_address, dropoff_address, distance_miles, estimated_duration_minutes,
  estimated_price, total_price, payment_status, payment_method, payment_reference,
  paid_at, status, accepted_at, en_route_at, picked_up_at, delivered_at
)
values (
  '00000000-0000-0000-0000-000000000104',
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000012',
  'van_trailer', '700 S 6th E, Rexburg, ID', '800 W 7th S, Rexburg, ID',
  6.30, 19, 42.00, 42.00, 'paid', 'demo_card', 'DEMO-PAID-104', now(), 'delivered', now(), now(), now(), now()
)
on conflict (id) do nothing;

-- Requested trip with a failed payment attempt.
insert into trips (
  id, customer_id, vehicle_type, pickup_address, dropoff_address,
  distance_miles, estimated_duration_minutes, estimated_price, total_price,
  payment_status, payment_method, payment_reference, status
)
values (
  '00000000-0000-0000-0000-000000000105',
  '00000000-0000-0000-0000-000000000001',
  'small_cargo_suv', '900 S 8th E, Rexburg, ID', '1000 W 9th S, Rexburg, ID',
  2.70, 9, 21.50, 21.50, 'failed', 'demo_card', 'DEMO-FAILED-105', 'requested'
)
on conflict (id) do nothing;

-- Customer-cancelled request: tests cancellation before driver acceptance.
insert into trips (
  id, customer_id, vehicle_type, pickup_address, dropoff_address,
  distance_miles, estimated_duration_minutes, estimated_price, total_price,
  payment_status, payment_method, payment_reference, status, cancelled_at,
  cancelled_by, cancellation_reason
)
values (
  '00000000-0000-0000-0000-000000000106',
  '00000000-0000-0000-0000-000000000001',
  'standard_pickup', '1100 S 10th E, Rexburg, ID', '1200 W 11th S, Rexburg, ID',
  4.10, 13, 26.00, 26.00, 'failed', 'demo_card', 'DEMO-CANCELLED-106',
  'cancelled', now(), '00000000-0000-0000-0000-000000000001', 'Customer changed plans'
)
on conflict (id) do nothing;

-- Driver-cancelled request with a refunded simulated payment.
insert into trips (
  id, customer_id, driver_id, vehicle_id, vehicle_type,
  pickup_address, dropoff_address, distance_miles, estimated_duration_minutes,
  estimated_price, total_price, payment_status, payment_method, payment_reference,
  paid_at, refunded_at, status, cancelled_at, cancelled_by, cancellation_reason
)
values (
  '00000000-0000-0000-0000-000000000107',
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000013',
  'standard_pickup', '1300 S 12th E, Rexburg, ID', '1400 W 13th S, Rexburg, ID',
  3.80, 12, 25.00, 25.00, 'refunded', 'demo_card', 'DEMO-REFUNDED-107',
  now(), now(), 'cancelled', now(), '00000000-0000-0000-0000-000000000005', 'Driver vehicle became unavailable'
)
on conflict (id) do nothing;

-- Delivered trip with a refunded payment and a second rating scenario.
insert into trips (
  id, customer_id, driver_id, vehicle_id, vehicle_type,
  pickup_address, dropoff_address, distance_miles, estimated_duration_minutes,
  estimated_price, total_price, payment_status, payment_method, payment_reference,
  paid_at, refunded_at, status, accepted_at, en_route_at, picked_up_at, delivered_at
)
values (
  '00000000-0000-0000-0000-000000000108',
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000013',
  'standard_pickup', '1500 S 14th E, Rexburg, ID', '1600 W 15th S, Rexburg, ID',
  7.00, 22, 45.00, 45.00, 'refunded', 'demo_card', 'DEMO-REFUNDED-108',
  now(), now(), 'delivered', now(), now(), now(), now()
)
on conflict (id) do nothing;

-- Fill the status history for the seeded workflows.
insert into trip_status_history (id, trip_id, status, changed_by, notes)
values
  ('00000000-0000-0000-0000-000001000101', '00000000-0000-0000-0000-000000000101', 'requested', null, 'Customer created the request'),
  ('00000000-0000-0000-0000-000001000102', '00000000-0000-0000-0000-000000000102', 'requested', null, 'Customer created the request'),
  ('00000000-0000-0000-0000-000001000103', '00000000-0000-0000-0000-000000000102', 'accepted', '00000000-0000-0000-0000-000000000002', 'Driver accepted the request'),
  ('00000000-0000-0000-0000-000001000104', '00000000-0000-0000-0000-000000000103', 'requested', null, 'Customer created the request'),
  ('00000000-0000-0000-0000-000001000105', '00000000-0000-0000-0000-000000000103', 'accepted', '00000000-0000-0000-0000-000000000005', 'Driver 2 accepted the request'),
  ('00000000-0000-0000-0000-000001000106', '00000000-0000-0000-0000-000000000103', 'en_route', '00000000-0000-0000-0000-000000000005', 'Driver started the trip'),
  ('00000000-0000-0000-0000-000001000107', '00000000-0000-0000-0000-000000000104', 'requested', null, 'Customer created the request'),
  ('00000000-0000-0000-0000-000001000108', '00000000-0000-0000-0000-000000000104', 'accepted', '00000000-0000-0000-0000-000000000002', 'Driver accepted the request'),
  ('00000000-0000-0000-0000-000001000109', '00000000-0000-0000-0000-000000000104', 'en_route', '00000000-0000-0000-0000-000000000002', 'Driver started the trip'),
  ('00000000-0000-0000-0000-000001000110', '00000000-0000-0000-0000-000000000104', 'picked_up', '00000000-0000-0000-0000-000000000002', 'Item was picked up'),
  ('00000000-0000-0000-0000-000001000111', '00000000-0000-0000-0000-000000000105', 'requested', null, 'Payment failed before driver assignment'),
  ('00000000-0000-0000-0000-000001000112', '00000000-0000-0000-0000-000000000106', 'requested', null, 'Customer created the request'),
  ('00000000-0000-0000-0000-000001000113', '00000000-0000-0000-0000-000000000107', 'requested', null, 'Customer created the request'),
  ('00000000-0000-0000-0000-000001000114', '00000000-0000-0000-0000-000000000107', 'accepted', '00000000-0000-0000-0000-000000000005', 'Driver 2 accepted the request'),
  ('00000000-0000-0000-0000-000001000115', '00000000-0000-0000-0000-000000000108', 'requested', null, 'Customer created the request'),
  ('00000000-0000-0000-0000-000001000116', '00000000-0000-0000-0000-000000000108', 'accepted', '00000000-0000-0000-0000-000000000005', 'Driver 2 accepted the request'),
  ('00000000-0000-0000-0000-000001000117', '00000000-0000-0000-0000-000000000108', 'en_route', '00000000-0000-0000-0000-000000000005', 'Driver started the trip'),
  ('00000000-0000-0000-0000-000001000118', '00000000-0000-0000-0000-000000000108', 'picked_up', '00000000-0000-0000-0000-000000000005', 'Item was picked up')
on conflict (trip_id, status) do nothing;

insert into ratings (id, trip_id, customer_id, driver_id, score, comment)
values
  ('00000000-0000-0000-0000-000002000104', '00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 5, 'Fast and careful delivery.'),
  ('00000000-0000-0000-0000-000002000108', '00000000-0000-0000-0000-000000000108', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', 3, 'Delivery was completed, but arrived late.')
on conflict (id) do nothing;

-- Demo drivers are already onboarded (phone verified, area, online) so the job
-- board works right after a reset. Driver 3 has no vehicle and must onboard.
update users set phone = '2085550101', phone_verified_at = now() where id = '00000000-0000-0000-0000-000000000001';
update users set phone = '2085550102', phone_verified_at = now() where id = '00000000-0000-0000-0000-000000000002';
update users set phone = '2085550105', phone_verified_at = now() where id = '00000000-0000-0000-0000-000000000005';
insert into driver_profiles (user_id, home_city, home_lat, home_lng, service_radius_miles, license_state, license_last4, license_expires_on, background_check_consent_at, terms_accepted_at, onboarding_completed_at, is_online, online_changed_at)
values
  ('00000000-0000-0000-0000-000000000002', 'Rexburg, Idaho', 43.826, -111.789, 25, 'ID', '0102', '2030-01-01', now(), now(), now(), true, now()),
  ('00000000-0000-0000-0000-000000000005', 'Rexburg, Idaho', 43.826, -111.789, 25, 'ID', '0105', '2030-01-01', now(), now(), now(), true, now())
on conflict (user_id) do nothing;

-- The demo customer is also a WeHaul admin (Admin tab), locally only.
update users set is_admin = true where email = 'customer@wehaul.demo';

-- Demo accounts count as having confirmed their email.
update users set email_verified_at = now() where email like '%@wehaul.demo';

alter table trips enable trigger trips_one_active_per_account;
