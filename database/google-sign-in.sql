-- Google sign-in: accounts created with Google have no password.
-- Safe to run more than once.
alter table users alter column password_hash drop not null;
alter table users add column if not exists google_sub text;
create unique index if not exists users_google_sub_key on users (google_sub) where google_sub is not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'users_has_sign_in_method') then
    alter table users add constraint users_has_sign_in_method check (password_hash is not null or google_sub is not null);
  end if;
end $$;
