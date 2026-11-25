-- Enforce one active customer request and one active driver job.
-- Existing data is kept; this trigger blocks future requests/acceptances when
-- an account already has active work and serializes concurrent attempts.
create or replace function enforce_one_active_trip_per_account()
returns trigger
language plpgsql
as $$
declare
  existing_trip uuid;
begin
  if tg_op = 'INSERT' and new.status = 'requested' then
    perform pg_advisory_xact_lock(hashtextextended('customer:' || new.customer_id::text, 0));
    select id into existing_trip from trips
      where customer_id = new.customer_id and status in ('requested','accepted','en_route','picked_up') limit 1;
    if existing_trip is not null then
      raise exception using errcode = '23505', message = 'You already have an active trip. Finish or cancel it before requesting another.';
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'requested' and new.status = 'accepted' then
    perform pg_advisory_xact_lock(hashtextextended('customer:' || new.customer_id::text, 0));
    perform pg_advisory_xact_lock(hashtextextended('driver:' || new.driver_id::text, 0));
    select id into existing_trip from trips
      where customer_id = new.customer_id and id <> new.id and status in ('requested','accepted','en_route','picked_up') limit 1;
    if existing_trip is not null then
      raise exception using errcode = '23505', message = 'This customer already has another active trip.';
    end if;
    select id into existing_trip from trips
      where driver_id = new.driver_id and id <> new.id and status in ('accepted','en_route','picked_up') limit 1;
    if existing_trip is not null then
      raise exception using errcode = '23505', message = 'You already have an active job. Complete it before accepting another request.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trips_one_active_per_account on trips;
create trigger trips_one_active_per_account
before insert or update of status on trips
for each row execute function enforce_one_active_trip_per_account();
