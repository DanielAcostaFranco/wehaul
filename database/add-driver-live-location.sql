-- Apply once to existing WeHaul Supabase projects to enable live driver tracking.
alter table trips add column if not exists driver_lat numeric(9,6);
alter table trips add column if not exists driver_lng numeric(9,6);
alter table trips add column if not exists driver_location_updated_at timestamptz;

do $$ begin
  alter table trips add constraint trips_driver_lat_valid check (driver_lat is null or driver_lat between -90 and 90);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table trips add constraint trips_driver_lng_valid check (driver_lng is null or driver_lng between -180 and 180);
exception when duplicate_object then null;
end $$;
