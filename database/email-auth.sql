-- Email verification and password reset links. Safe to run more than once.
alter table users add column if not exists email_verified_at timestamptz;
-- Google already verified these addresses.
update users set email_verified_at = created_at where email_verified_at is null and google_sub is not null;
-- Demo accounts use made-up addresses; count them as confirmed.
update users set email_verified_at = created_at where email_verified_at is null and email like '%@wehaul.demo';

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
