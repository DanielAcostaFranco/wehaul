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
