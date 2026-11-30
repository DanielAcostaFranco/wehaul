-- WeHaul database schema
-- PostgreSQL / Supabase compatible
-- Authentication is handled by the Node/Express API; password_hash is never exposed to clients.

create extension if not exists pgcrypto;

do $$
begin
  create type user_role as enum ('customer', 'driver');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type vehicle_type as enum ('small_cargo_suv', 'standard_pickup', 'van_trailer');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type trip_status as enum ('requested', 'accepted', 'en_route', 'picked_up', 'delivered', 'cancelled');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type payment_status as enum ('pending', 'paid', 'failed', 'refunded');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type payment_method as enum ('demo_card', 'cash_demo');
exception
  when duplicate_object then null;
end $$;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  full_name varchar(120) not null,
  email varchar(255) not null unique,
  password_hash text,              -- null for Google-only accounts
  google_sub text,                 -- Google account id (Google sign-in)
  role user_role not null,
  phone varchar(30),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_email_lowercase check (email = lower(email)),
  constraint users_has_sign_in_method check (password_hash is not null or google_sub is not null)
);
create unique index if not exists users_google_sub_key on users (google_sub) where google_sub is not null;

create table if not exists vehicles (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references users(id) on delete cascade,
  type vehicle_type not null,
  make_model varchar(120),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id) on delete restrict,
  driver_id uuid references users(id) on delete restrict,
  vehicle_id uuid references vehicles(id) on delete set null,
  pickup_address text not null,
  pickup_lat numeric(9,6),
  pickup_lng numeric(9,6),
  dropoff_address text not null,
  dropoff_lat numeric(9,6),
  dropoff_lng numeric(9,6),
  driver_lat numeric(9,6),
  driver_lng numeric(9,6),
  driver_location_updated_at timestamptz,
  vehicle_type vehicle_type not null,
  distance_miles numeric(7,2) not null default 0,
  estimated_duration_minutes integer not null default 0,
  estimated_price numeric(10,2) not null default 0,
  total_price numeric(10,2),
  payment_status payment_status not null default 'pending',
  payment_method payment_method,
  payment_reference varchar(100),
  paid_at timestamptz,
  refunded_at timestamptz,
  status trip_status not null default 'requested',
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  en_route_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid references users(id) on delete set null,
  cancellation_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trips_distance_nonnegative check (distance_miles >= 0),
  constraint trips_duration_nonnegative check (estimated_duration_minutes >= 0),
  constraint trips_price_nonnegative check (estimated_price >= 0),
  constraint trips_total_price_nonnegative check (total_price is null or total_price >= 0),
  constraint trips_payment_amount_consistent check (payment_status = 'pending' or total_price is not null),
  constraint trips_payment_method_consistent check (payment_status = 'pending' or payment_method is not null),
  constraint trips_pickup_lat_valid check (pickup_lat is null or pickup_lat between -90 and 90),
  constraint trips_pickup_lng_valid check (pickup_lng is null or pickup_lng between -180 and 180),
  constraint trips_dropoff_lat_valid check (dropoff_lat is null or dropoff_lat between -90 and 90),
  constraint trips_dropoff_lng_valid check (dropoff_lng is null or dropoff_lng between -180 and 180)
);

-- Keeps the script safe to rerun against a database created before total_price was added.
alter table trips add column if not exists total_price numeric(10,2);
alter table trips add column if not exists payment_status payment_status not null default 'pending';
alter table trips add column if not exists payment_method payment_method;
alter table trips add column if not exists payment_reference varchar(100);
alter table trips add column if not exists paid_at timestamptz;
alter table trips add column if not exists refunded_at timestamptz;
alter table trips add column if not exists cancelled_by uuid references users(id) on delete set null;
alter table trips add column if not exists cancellation_reason text;
alter table trips add column if not exists driver_lat numeric(9,6);
alter table trips add column if not exists driver_lng numeric(9,6);
alter table trips add column if not exists driver_location_updated_at timestamptz;
do $$
begin
  alter table trips add constraint trips_total_price_nonnegative
    check (total_price is null or total_price >= 0);
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table trips add constraint trips_payment_amount_consistent
    check (payment_status = 'pending' or total_price is not null);
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table trips add constraint trips_payment_method_consistent
    check (payment_status = 'pending' or payment_method is not null);
exception
  when duplicate_object then null;
end $$;

create table if not exists trip_status_history (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  status trip_status not null,
  changed_by uuid references users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists ratings (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null unique references trips(id) on delete cascade,
  customer_id uuid not null references users(id) on delete restrict,
  driver_id uuid not null references users(id) on delete restrict,
  score integer not null check (score between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

create index if not exists idx_users_role on users(role);
create index if not exists idx_vehicles_driver on vehicles(driver_id);
create index if not exists idx_trips_customer on trips(customer_id);
create index if not exists idx_trips_driver on trips(driver_id);
create index if not exists idx_trips_status on trips(status);
create index if not exists idx_trips_payment_status on trips(payment_status);
create index if not exists idx_trip_history_trip on trip_status_history(trip_id, created_at);
create unique index if not exists idx_trip_history_unique_status on trip_status_history(trip_id, status);
create index if not exists idx_ratings_driver on ratings(driver_id);
create index if not exists idx_trips_requested_open on trips(requested_at) where status = 'requested' and driver_id is null;

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists users_set_updated_at on users;
create trigger users_set_updated_at
before update on users
for each row execute function set_updated_at();

drop trigger if exists trips_set_updated_at on trips;
create trigger trips_set_updated_at
before update on trips
for each row execute function set_updated_at();

create or replace function validate_trip_status_transition()
returns trigger
language plpgsql
as $$
begin
  if new.status = old.status then
    return new;
  end if;

  if not (
    (old.status = 'requested' and new.status in ('accepted', 'cancelled')) or
    (old.status = 'accepted' and new.status in ('en_route', 'cancelled', 'requested')) or
    (old.status = 'en_route' and new.status in ('picked_up', 'cancelled', 'requested')) or
    (old.status = 'picked_up' and new.status = 'delivered')
  ) then
    raise exception 'Invalid trip status transition: % -> %', old.status, new.status;
  end if;

  if new.status = 'requested' then
    -- Released by the driver: clear the assignment so the trip is a clean open request.
    new.driver_id = null;
    new.vehicle_id = null;
    new.accepted_at = null;
    new.en_route_at = null;
    new.driver_lat = null;
    new.driver_lng = null;
    new.driver_location_updated_at = null;
  elsif new.status = 'accepted' and new.accepted_at is null then
    new.accepted_at = now();
  elsif new.status = 'en_route' and new.en_route_at is null then
    new.en_route_at = now();
  elsif new.status = 'picked_up' and new.picked_up_at is null then
    new.picked_up_at = now();
  elsif new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at = now();
  elsif new.status = 'cancelled' and new.cancelled_at is null then
    new.cancelled_at = now();
  end if;

  return new;
end;
$$;

drop trigger if exists trips_validate_status on trips;
create trigger trips_validate_status
before update of status on trips
for each row execute function validate_trip_status_transition();

create or replace function enforce_one_active_trip_per_account()
returns trigger
language plpgsql
as $$
declare
  existing_trip uuid;
begin
  if tg_op = 'INSERT' and new.status = 'requested' then
    perform pg_advisory_xact_lock(hashtextextended('customer:' || new.customer_id::text, 0));
    select id into existing_trip from trips
      where customer_id = new.customer_id and status in ('requested','accepted','en_route','picked_up') limit 1;
    if existing_trip is not null then
      raise exception using errcode = '23505', message = 'You already have an active trip. Finish or cancel it before requesting another.';
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'requested' and new.status = 'accepted' then
    perform pg_advisory_xact_lock(hashtextextended('customer:' || new.customer_id::text, 0));
    perform pg_advisory_xact_lock(hashtextextended('driver:' || new.driver_id::text, 0));
    select id into existing_trip from trips
      where customer_id = new.customer_id and id <> new.id and status in ('requested','accepted','en_route','picked_up') limit 1;
    if existing_trip is not null then
      raise exception using errcode = '23505', message = 'This customer already has another active trip.';
    end if;
    select id into existing_trip from trips
      where driver_id = new.driver_id and id <> new.id and status in ('accepted','en_route','picked_up') limit 1;
    if existing_trip is not null then
      raise exception using errcode = '23505', message = 'You already have an active job. Complete it before accepting another request.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trips_one_active_per_account on trips;
create trigger trips_one_active_per_account
before insert or update of status on trips
for each row execute function enforce_one_active_trip_per_account();

create or replace function record_trip_status_change()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into trip_status_history (trip_id, status)
    values (new.id, new.status)
    on conflict (trip_id, status) do update
      set created_at = now(), changed_by = null, notes = null;
  end if;
  return new;
end;
$$;

drop trigger if exists trips_record_status on trips;
create trigger trips_record_status
after insert or update of status on trips
for each row execute function record_trip_status_change();

-- Driver onboarding (Uber-style): where the driver works, their license, their
-- vehicle details, and whether they are online. Safe to run more than once.

create table if not exists driver_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  home_city varchar(120),
  home_lat numeric(9,6),
  home_lng numeric(9,6),
  service_radius_miles integer not null default 25,
  license_state char(2),
  license_last4 varchar(4),          -- only the last 4 characters are kept
  license_expires_on date,
  background_check_consent_at timestamptz,
  terms_accepted_at timestamptz,
  onboarding_completed_at timestamptz,
  is_online boolean not null default false,
  online_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint driver_profiles_radius_valid check (service_radius_miles between 5 and 100),
  constraint driver_profiles_home_lat_valid check (home_lat is null or home_lat between -90 and 90),
  constraint driver_profiles_home_lng_valid check (home_lng is null or home_lng between -180 and 180)
);
-- Only the API (service role) reads or writes driver profiles.
alter table driver_profiles enable row level security;

alter table vehicles add column if not exists year smallint;
alter table vehicles add column if not exists color varchar(40);
alter table vehicles add column if not exists license_plate varchar(12);
alter table vehicles add column if not exists plate_state char(2);

-- Drivers that already have a vehicle (the demo accounts) count as onboarded.
insert into driver_profiles (user_id, onboarding_completed_at, terms_accepted_at, is_online, online_changed_at)
select u.id, now(), now(), true, now()
from users u
where u.role = 'driver' and exists (select 1 from vehicles v where v.driver_id = u.id)
on conflict (user_id) do nothing;

-- Phone verification by SMS code. Safe to run more than once.
alter table users add column if not exists phone_verified_at timestamptz;

-- One pending verification per user. In demo mode the code is stored hashed;
-- with Twilio Verify, Twilio keeps the code and this row only tracks resend limits.
create table if not exists phone_verifications (
  user_id uuid primary key references users(id) on delete cascade,
  phone varchar(20) not null,
  provider varchar(10) not null default 'demo',
  code_hash text,
  expires_at timestamptz,
  attempts integer not null default 0,
  last_sent_at timestamptz,
  sends_in_window integer not null default 0,
  window_started_at timestamptz,
  created_at timestamptz not null default now()
);
-- Only the API (service role) reads or writes verification codes.
alter table phone_verifications enable row level security;

-- Security hardening before going public. Safe to run more than once.
--
-- WeHaul's browser app never talks to Supabase directly: every read and write
-- goes through the Express API, which uses the service-role key (that key
-- bypasses row level security). Turning RLS on with no policies therefore
-- changes nothing for the app, but it stops anyone holding the project's public
-- "anon" key from reading or editing tables through Supabase's REST API.

alter table users enable row level security;
alter table vehicles enable row level security;
alter table trips enable row level security;
alter table trip_status_history enable row level security;
alter table ratings enable row level security;
alter table driver_profiles enable row level security;
alter table phone_verifications enable row level security;

-- Unused helper that let any caller change any trip's status. The API updates
-- statuses itself after checking who is asking.
drop function if exists advance_trip_status(uuid, trip_status, uuid);

-- Trigger functions run with a fixed search_path (Supabase security advisor).
alter function set_updated_at() set search_path = public;
alter function validate_trip_status_transition() set search_path = public;
alter function enforce_one_active_trip_per_account() set search_path = public;
alter function record_trip_status_change() set search_path = public;

-- Email verification and password reset links. Safe to run more than once.
alter table users add column if not exists email_verified_at timestamptz;
-- Google already verified these addresses.
update users set email_verified_at = created_at where email_verified_at is null and google_sub is not null;

-- One-time links (password reset, email verification). Only a SHA-256 hash of
-- the token is stored, so a database leak does not expose usable links.
create table if not exists auth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  purpose varchar(20) not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint auth_tokens_purpose_valid check (purpose in ('password_reset', 'email_verify'))
);
create index if not exists idx_auth_tokens_user_purpose on auth_tokens(user_id, purpose, created_at);
-- Only the API (service role) reads or writes tokens.
alter table auth_tokens enable row level security;
