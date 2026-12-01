-- Account settings (email change) and admins. Safe to run more than once.
alter table users add column if not exists pending_email varchar(255);
alter table users add column if not exists is_admin boolean not null default false;

alter table auth_tokens drop constraint if exists auth_tokens_purpose_valid;
alter table auth_tokens add constraint auth_tokens_purpose_valid check (purpose in ('password_reset', 'email_verify', 'email_change'));
