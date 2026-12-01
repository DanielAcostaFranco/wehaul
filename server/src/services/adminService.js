import supabase from '../config/supabase.js';
import { forgetUserStatus } from '../middleware/auth.js';
import { publishTripChange } from './realtime.js';

// Support tools for WeHaul staff (users.is_admin): find people and trips,
// suspend or restore accounts, cancel a stuck trip.

const ACTIVE = ['requested', 'accepted', 'en_route', 'picked_up'];
const USER_FIELDS = 'id, full_name, email, role, phone, phone_verified_at, email_verified_at, is_active, is_admin, google_sub, created_at';

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, expose: true, ...(code ? { code } : {}) });
}

// Text for a PostgREST "ilike" filter: escape wildcards and characters that
// would break the or() filter syntax.
export function searchPattern(query) {
  const text = String(query || '').trim().slice(0, 80).replace(/[%_\\]/g, (char) => `\\${char}`).replace(/[,()]/g, ' ');
  return text ? `%${text}%` : null;
}

export async function adminStats() {
  const count = async (table, build) => {
    const { count: value, error } = await build(supabase.from(table).select('*', { count: 'exact', head: true }));
    if (error) throw error;
    return value || 0;
  };
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const [customers, drivers, onlineDrivers, activeTrips, tripsWeek, deliveredWeek] = await Promise.all([
    count('users', (q) => q.eq('role', 'customer').eq('is_active', true)),
    count('users', (q) => q.eq('role', 'driver').eq('is_active', true)),
    count('driver_profiles', (q) => q.eq('is_online', true)),
    count('trips', (q) => q.in('status', ACTIVE)),
    count('trips', (q) => q.gte('created_at', since)),
    count('trips', (q) => q.eq('status', 'delivered').gte('created_at', since)),
  ]);
  return { customers, drivers, online_drivers: onlineDrivers, active_trips: activeTrips, trips_last_7_days: tripsWeek, delivered_last_7_days: deliveredWeek };
}

export async function listUsers({ q, role, status } = {}) {
  let query = supabase.from('users').select(USER_FIELDS).not('email', 'like', 'deleted-%@deleted.wehaul').order('created_at', { ascending: false }).limit(50);
  const pattern = searchPattern(q);
  if (pattern) query = query.or(`full_name.ilike.${pattern},email.ilike.${pattern},phone.ilike.${pattern}`);
  if (role === 'customer' || role === 'driver') query = query.eq('role', role);
  if (status === 'suspended') query = query.eq('is_active', false);
  if (status === 'active') query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throw error;
  return data.map(({ google_sub: googleSub, ...user }) => ({ ...user, google_linked: Boolean(googleSub) }));
}

export async function setUserActive(adminId, userId, active) {
  if (adminId === userId) throw httpError(400, "You can't suspend your own account.");
  if (!active) {
    const { data: trip, error } = await supabase.from('trips').select('id').or(`customer_id.eq.${userId},driver_id.eq.${userId}`).in('status', ACTIVE).limit(1).maybeSingle();
    if (error) throw error;
    if (trip) throw httpError(409, 'This person has an active trip. Cancel it first, then suspend the account.', 'ACTIVE_TRIP_EXISTS');
  }
  const { data, error } = await supabase.from('users').update({ is_active: active, updated_at: new Date().toISOString() }).eq('id', userId).not('email', 'like', 'deleted-%@deleted.wehaul').select(USER_FIELDS).maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(404, 'User not found.');
  if (!active) await supabase.from('driver_profiles').update({ is_online: false }).eq('user_id', userId);
  forgetUserStatus(userId);
  return data;
}

export async function listTrips({ status, q } = {}) {
  let query = supabase.from('trips').select('id, status, customer_id, driver_id, pickup_address, dropoff_address, vehicle_type, estimated_price, payment_status, created_at, cancellation_reason').order('created_at', { ascending: false }).limit(50);
  if (status === 'active') query = query.in('status', ACTIVE);
  else if (['requested', 'accepted', 'en_route', 'picked_up', 'delivered', 'cancelled'].includes(status)) query = query.eq('status', status);
  const pattern = searchPattern(q);
  if (pattern) query = query.or(`pickup_address.ilike.${pattern},dropoff_address.ilike.${pattern}`);
  const { data: trips, error } = await query;
  if (error) throw error;
  const ids = [...new Set(trips.flatMap((trip) => [trip.customer_id, trip.driver_id]).filter(Boolean))];
  const { data: people, error: peopleError } = ids.length ? await supabase.from('users').select('id, full_name, email').in('id', ids) : { data: [] };
  if (peopleError) throw peopleError;
  const byId = new Map(people.map((person) => [person.id, person]));
  return trips.map((trip) => ({ ...trip, customer: byId.get(trip.customer_id) || null, driver: byId.get(trip.driver_id) || null }));
}

// Support cancel: no fee, everyone involved is told right away.
export async function adminCancelTrip(adminId, tripId, reason) {
  const { data: current, error: readError } = await supabase.from('trips').select('id, status, driver_id').eq('id', tripId).maybeSingle();
  if (readError) throw readError;
  if (!current) throw httpError(404, 'Trip not found.');
  if (!['requested', 'accepted', 'en_route'].includes(current.status)) {
    throw httpError(409, current.status === 'picked_up' ? 'The items are already on board; finish the delivery instead.' : 'This trip is already finished.');
  }
  const note = `Cancelled by WeHaul support${reason ? `: ${String(reason).trim().slice(0, 200)}` : ''}`;
  const { data, error } = await supabase.from('trips').update({ status: 'cancelled', cancelled_by: adminId, cancellation_reason: note }).eq('id', tripId).eq('status', current.status).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(409, 'The trip changed meanwhile. Reload and try again.');
  publishTripChange(data, { previousDriverId: current.driver_id, reason: 'cancelled_by_support' });
  return data;
}
