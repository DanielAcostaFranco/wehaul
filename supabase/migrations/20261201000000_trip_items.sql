-- What is being moved: description, stairs, help, notes and photos. Safe to run more than once.
alter table trips add column if not exists items_description text;
alter table trips add column if not exists pickup_stairs smallint not null default 0;
alter table trips add column if not exists pickup_elevator boolean not null default false;
alter table trips add column if not exists dropoff_stairs smallint not null default 0;
alter table trips add column if not exists dropoff_elevator boolean not null default false;
alter table trips add column if not exists needs_help boolean not null default false;
alter table trips add column if not exists driver_notes text;
alter table trips add column if not exists photo_paths text[] not null default '{}';
alter table trips add column if not exists extras_price numeric(10,2) not null default 0;
do $$ begin
  alter table trips add constraint trips_stairs_valid check (pickup_stairs between 0 and 10 and dropoff_stairs between 0 and 10);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table trips add constraint trips_photos_max check (coalesce(array_length(photo_paths, 1), 0) <= 5);
exception when duplicate_object then null; end $$;

-- Private bucket for item photos (2 MB each). Only the API (service role) reads
-- or writes; the app shows them through short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-photos', 'trip-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
