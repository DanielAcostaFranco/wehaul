// Frees the demo accounts so a live demo can start clean.
//
//   npm run demo:reset            show what would change (no writes)
//   npm run demo:reset -- --apply close the old active trips
//
// Only accounts ending in @wehaul.demo are touched. Nothing is deleted:
// old open trips are cancelled (or completed, if the items were already
// picked up) so their history stays in the database.
import 'dotenv/config';
import supabase from '../src/config/supabase.js';

const apply = process.argv.includes('--apply');
const reason = 'Closed by demo reset';

if (!supabase) {
  console.error('Supabase is not configured. Add server/.env credentials.');
  process.exit(1);
}

const { data: users, error: usersError } = await supabase.from('users').select('id, email').like('email', '%@wehaul.demo');
if (usersError) throw usersError;
const ids = users.map((user) => user.id);
const idList = `(${ids.join(',')})`;

const { data: trips, error: tripsError } = await supabase.from('trips')
  .select('id, status, customer_id, driver_id')
  .in('status', ['requested', 'accepted', 'en_route', 'picked_up'])
  .or(`customer_id.in.${idList},driver_id.in.${idList}`);
if (tripsError) throw tripsError;

const toCancel = trips.filter((trip) => trip.status !== 'picked_up');
const toDeliver = trips.filter((trip) => trip.status === 'picked_up');
console.log(`${users.length} demo accounts, ${trips.length} active trips: ${toCancel.length} to cancel, ${toDeliver.length} to mark delivered.`);

if (!apply) {
  console.log('Dry run only. Re-run with --apply to make these changes.');
  process.exit(0);
}

const cleared = { driver_lat: null, driver_lng: null, driver_location_updated_at: null };
if (toCancel.length) {
  const { error } = await supabase.from('trips').update({ status: 'cancelled', cancellation_reason: reason, ...cleared }).in('id', toCancel.map((trip) => trip.id));
  if (error) throw error;
}
if (toDeliver.length) {
  const { error } = await supabase.from('trips').update({ status: 'delivered', ...cleared }).in('id', toDeliver.map((trip) => trip.id));
  if (error) throw error;
}
console.log(`Done. Cancelled ${toCancel.length} and completed ${toDeliver.length} demo trips.`);
