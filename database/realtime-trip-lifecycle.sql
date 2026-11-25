-- Apply once to existing WeHaul Supabase projects (SQL Editor → Run).
-- Safe to run more than once.
--
-- Enables the full trip lifecycle used by the real-time app:
--   * a customer may cancel until pickup (requested, accepted, en_route → cancelled)
--   * a driver may release a job before pickup (accepted, en_route → requested),
--     which returns it to the open job board for another driver
--   * status history keeps the latest time of each status, so a trip that is
--     accepted a second time after a release is still recorded.

create or replace function validate_trip_status_transition()
returns trigger
language plpgsql
as $$
begin
  if new.status = old.status then
    return new;
  end if;

  if not (
    (old.status = 'requested' and new.status in ('accepted', 'cancelled')) or
    (old.status = 'accepted' and new.status in ('en_route', 'cancelled', 'requested')) or
    (old.status = 'en_route' and new.status in ('picked_up', 'cancelled', 'requested')) or
    (old.status = 'picked_up' and new.status = 'delivered')
  ) then
    raise exception 'Invalid trip status transition: % -> %', old.status, new.status;
  end if;

  if new.status = 'requested' then
    -- Released by the driver: clear the assignment so the trip is a clean open request.
    new.driver_id = null;
    new.vehicle_id = null;
    new.accepted_at = null;
    new.en_route_at = null;
    new.driver_lat = null;
    new.driver_lng = null;
    new.driver_location_updated_at = null;
  elsif new.status = 'accepted' and new.accepted_at is null then
    new.accepted_at = now();
  elsif new.status = 'en_route' and new.en_route_at is null then
    new.en_route_at = now();
  elsif new.status = 'picked_up' and new.picked_up_at is null then
    new.picked_up_at = now();
  elsif new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at = now();
  elsif new.status = 'cancelled' and new.cancelled_at is null then
    new.cancelled_at = now();
  end if;

  return new;
end;
$$;

create or replace function record_trip_status_change()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into trip_status_history (trip_id, status)
    values (new.id, new.status)
    on conflict (trip_id, status) do update
      set created_at = now(), changed_by = null, notes = null;
  end if;
  return new;
end;
$$;

-- Speeds up the job board and the request-timeout check.
create index if not exists idx_trips_requested_open on trips(requested_at) where status = 'requested' and driver_id is null;
