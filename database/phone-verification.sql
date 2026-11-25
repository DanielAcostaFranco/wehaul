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
