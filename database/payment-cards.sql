-- Saved demo payment cards (December 8, 2026). Run once in the production SQL
-- editor. Safe to re-run. Payments stay simulated: the full card number and the
-- CVC never leave the customer's browser; only brand, last 4 and expiry are kept.
create table if not exists payment_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  brand varchar(20) not null,
  last4 char(4) not null,
  exp_month smallint not null,
  exp_year smallint not null,
  holder_name varchar(120),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  constraint payment_cards_last4_digits check (last4 ~ '^[0-9]{4}$'),
  constraint payment_cards_exp_valid check (exp_month between 1 and 12 and exp_year between 2000 and 2100)
);
create index if not exists idx_payment_cards_user on payment_cards(user_id);
-- Only the API (service role) reads or writes cards.
alter table payment_cards enable row level security;

-- What the receipt shows, e.g. "Visa •••• 1111". Kept on the trip so it still
-- reads right if the card is removed later.
alter table trips add column if not exists payment_label varchar(60);
