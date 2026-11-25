-- Security hardening before going public. Safe to run more than once.
--
-- WeHaul's browser app never talks to Supabase directly: every read and write
-- goes through the Express API, which uses the service-role key (that key
-- bypasses row level security). Turning RLS on with no policies therefore
-- changes nothing for the app, but it stops anyone holding the project's public
-- "anon" key from reading or editing tables through Supabase's REST API.

alter table users enable row level security;
alter table vehicles enable row level security;
alter table trips enable row level security;
alter table trip_status_history enable row level security;
alter table ratings enable row level security;
alter table driver_profiles enable row level security;
alter table phone_verifications enable row level security;

-- Unused helper that let any caller change any trip's status. The API updates
-- statuses itself after checking who is asking.
drop function if exists advance_trip_status(uuid, trip_status, uuid);

-- Trigger functions run with a fixed search_path (Supabase security advisor).
alter function set_updated_at() set search_path = public;
alter function validate_trip_status_transition() set search_path = public;
alter function enforce_one_active_trip_per_account() set search_path = public;
alter function record_trip_status_change() set search_path = public;
