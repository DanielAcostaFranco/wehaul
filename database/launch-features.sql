-- Launch features (December 1, 2026): trip items + photos, account settings,
-- admins, push notifications. Run once in the production SQL editor. Safe to re-run.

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

-- Account settings (email change) and admins. Safe to run more than once.
alter table users add column if not exists pending_email varchar(255);
alter table users add column if not exists is_admin boolean not null default false;

alter table auth_tokens drop constraint if exists auth_tokens_purpose_valid;
alter table auth_tokens add constraint auth_tokens_purpose_valid check (purpose in ('password_reset', 'email_verify', 'email_change'));

-- Web push subscriptions (one per browser/device). Safe to run more than once.
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent varchar(200),
  created_at timestamptz not null default now()
);
create index if not exists idx_push_subscriptions_user on push_subscriptions(user_id);
-- Only the API (service role) reads or writes subscriptions.
alter table push_subscriptions enable row level security;

-- Make the WeHaul owner an admin (Admin tab).
update users set is_admin = true where email = 'danielubereats3@gmail.com';
