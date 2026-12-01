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
