import supabase from '../config/supabase.js';
import { signPhotos } from './photos.js';
import { CANCELLATION_FEE, DRIVER_SHARE, PAYMENT_METHODS, cancellationFeeFor, driverEarnings, paymentReference } from './pricing.js';

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Add server/.env credentials.');
}

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, ...(code ? { code } : {}) });
}

const activeStatuses = ['requested', 'accepted', 'en_route', 'picked_up'];
const driverActiveStatuses = ['accepted', 'en_route', 'picked_up'];
// Customers may cancel until the items are in the truck; drivers may hand a job
// back to the queue until pickup (like Uber/Lugg, before the load is on board).
const customerCancellableStatuses = ['requested', 'accepted', 'en_route'];
const driverReleasableStatuses = ['accepted', 'en_route'];
export const REQUEST_TIMEOUT_MINUTES = Number(process.env.REQUEST_TIMEOUT_MINUTES) || 30;
const MAX_REASON_LENGTH = 300;
const MAX_COMMENT_LENGTH = 500;

export function isActiveTripStatus(status) {
  return activeStatuses.includes(status);
}

export function canCustomerCancel(status) {
  return customerCancellableStatuses.includes(status);
}

export function canDriverRelease(status) {
  return driverReleasableStatuses.includes(status);
}

function activeTripConflict(message) {
  return httpError(409, message, 'ACTIVE_TRIP_EXISTS');
}

export function isVehicleCompatible(tripVehicleType, vehicleType) {
  return Boolean(tripVehicleType && vehicleType && tripVehicleType === vehicleType);
}

export function cleanText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export function validateRating(score, comment) {
  if (!Number.isInteger(score) || score < 1 || score > 5) throw httpError(400, 'Choose a rating from 1 to 5 stars.');
  if (comment != null && typeof comment !== 'string') throw httpError(400, 'The comment must be text.');
  return { score, comment: cleanText(comment, MAX_COMMENT_LENGTH) };
}

export async function getTrips(userId, role) {
  requireSupabase();
  const ownerColumn = role === 'customer' ? 'customer_id' : 'driver_id';
  const { data, error } = await supabase.from('trips').select('*').eq(ownerColumn, userId).order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function getVehicles(driverId) {
  requireSupabase();
  const { data, error } = await supabase.from('vehicles').select('*').eq('driver_id', driverId).order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

// Full trip view for the trip screen: the trip, who is involved, the vehicle,
// status history, and the rating. Only the customer, the assigned driver, or a
// driver looking at an open job may read it.
export async function getTripDetails(tripId, user) {
  requireSupabase();
  const { data: trip, error } = await supabase.from('trips').select('*').eq('id', tripId).maybeSingle();
  if (error) throw error;
  if (!trip) throw httpError(404, 'Trip not found.');
  const isCustomer = trip.customer_id === user.sub;
  const isDriver = trip.driver_id === user.sub;
  const isOpenJob = user.role === 'driver' && trip.status === 'requested' && !trip.driver_id;
  if (!isCustomer && !isDriver && !isOpenJob) throw httpError(404, 'Trip not found.');

  const [history, driver, vehicle, customer, rating, driverRatings] = await Promise.all([
    supabase.from('trip_status_history').select('status, created_at, notes').eq('trip_id', tripId).order('created_at', { ascending: true }),
    trip.driver_id ? supabase.from('users').select('id, full_name, phone, phone_verified_at').eq('id', trip.driver_id).maybeSingle() : { data: null },
    trip.vehicle_id ? supabase.from('vehicles').select('id, type, make_model, color, license_plate, plate_state').eq('id', trip.vehicle_id).maybeSingle() : { data: null },
    supabase.from('users').select('id, full_name, phone, phone_verified_at').eq('id', trip.customer_id).maybeSingle(),
    supabase.from('ratings').select('score, comment, created_at').eq('trip_id', tripId).maybeSingle(),
    trip.driver_id ? supabase.from('ratings').select('score').eq('driver_id', trip.driver_id) : { data: [] },
  ]);
  for (const result of [history, driver, vehicle, customer, rating, driverRatings]) if (result.error) throw result.error;

  const scores = (driverRatings.data || []).map((row) => row.score);
  const photos = await signPhotos(trip.photo_paths || []);
  // Phone numbers are shared only between the two people on a trip that is in progress.
  const inProgress = driverActiveStatuses.includes(trip.status);
  const contact = (person) => (inProgress && person?.phone_verified_at ? person.phone : null);
  return {
    trip: isOpenJob ? { ...trip, driver_lat: null, driver_lng: null } : trip,
    history: history.data || [],
    driver: driver.data ? { id: driver.data.id, full_name: driver.data.full_name, phone: isCustomer ? contact(driver.data) : null, rating_average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : null, rating_count: scores.length } : null,
    vehicle: vehicle.data ? { ...vehicle.data, license_plate: isCustomer || isDriver ? vehicle.data.license_plate : null } : null,
    customer: customer.data ? { id: customer.data.id, full_name: isCustomer || isDriver ? customer.data.full_name : customer.data.full_name.split(' ')[0], phone: isDriver ? contact(customer.data) : null } : null,
    rating: rating.data,
    photos,
    payment: {
      method_label: trip.payment_label || PAYMENT_METHODS[trip.payment_method] || 'Not set',
      cancellation_fee_now: cancellationFeeFor(trip.status, trip.estimated_price),
      cancellation_fee: CANCELLATION_FEE,
      driver_share: DRIVER_SHARE,
      driver_earnings: isCustomer ? undefined : driverEarnings(trip.payment_status === 'paid' ? trip.total_price : trip.estimated_price),
    },
  };
}

export async function createTrip(tripInput) {
  requireSupabase();
  const { data: activeTrip, error: activeTripError } = await supabase.from('trips')
    .select('id').eq('customer_id', tripInput.customer_id).in('status', activeStatuses).limit(1).maybeSingle();
  if (activeTripError) throw activeTripError;
  if (activeTrip) throw activeTripConflict('You already have an active trip. Finish or cancel it before requesting another.');
  const { data, error } = await supabase.from('trips').insert(tripInput).select().single();
  if (error) throw error;
  return data;
}

export async function getAvailableTrips() {
  requireSupabase();
  const { data, error } = await supabase.from('trips').select('*').eq('status', 'requested').is('driver_id', null).order('created_at', { ascending: true });
  if (error) throw error;
  return data.map(({ driver_lat: _lat, driver_lng: _lng, ...trip }) => trip);
}

async function recordChangedBy(tripId, status, userId, notes = null) {
  const { error } = await supabase.from('trip_status_history')
    .update({ changed_by: userId, ...(notes ? { notes } : {}) })
    .eq('trip_id', tripId).eq('status', status);
  if (error) console.warn(`Could not record who changed trip ${tripId}: ${error.message}`);
}

export async function acceptTrip(tripId, driverId, vehicleId) {
  requireSupabase();
  const { data: activeTrip, error: activeTripError } = await supabase.from('trips')
    .select('id').eq('driver_id', driverId).in('status', driverActiveStatuses).limit(1).maybeSingle();
  if (activeTripError) throw activeTripError;
  if (activeTrip) throw activeTripConflict('You already have an active job. Complete it before accepting another request.');

  const { data: vehicle, error: vehicleError } = await supabase.from('vehicles').select('id, driver_id, type, is_active').eq('id', vehicleId).eq('driver_id', driverId).maybeSingle();
  if (vehicleError) throw vehicleError;
  if (!vehicle || !vehicle.is_active) throw httpError(400, 'The selected vehicle is not available for this driver.');

  const { data: trip, error: tripError } = await supabase.from('trips').select('id, vehicle_type, customer_id').eq('id', tripId).eq('status', 'requested').is('driver_id', null).maybeSingle();
  if (tripError) throw tripError;
  if (!trip) throw httpError(409, 'This request was already accepted or is no longer available.', 'TRIP_TAKEN');
  if (trip.customer_id === driverId) throw httpError(400, 'You cannot accept your own request.');
  if (!isVehicleCompatible(trip.vehicle_type, vehicle.type)) {
    throw httpError(400, 'The selected vehicle is not compatible with this request.');
  }

  // The status/driver filters make this an atomic compare-and-set: if two
  // drivers tap Accept at the same time only one update matches.
  const { data, error } = await supabase.from('trips').update({ driver_id: driverId, vehicle_id: vehicleId, status: 'accepted' }).eq('id', tripId).eq('status', 'requested').is('driver_id', null).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(409, 'This request was already accepted or is no longer available.', 'TRIP_TAKEN');
  await recordChangedBy(tripId, 'accepted', driverId);
  return data;
}

export async function cancelTripByCustomer(tripId, customerId, reason) {
  requireSupabase();
  const { data: current, error: readError } = await supabase.from('trips').select('id, status, driver_id, estimated_price, payment_method').eq('id', tripId).eq('customer_id', customerId).maybeSingle();
  if (readError) throw readError;
  if (!current) throw httpError(404, 'Trip not found.');
  if (!canCustomerCancel(current.status)) {
    throw httpError(409, current.status === 'picked_up'
      ? 'Your items are already in the vehicle. Contact your driver to change the delivery.'
      : 'This trip can no longer be cancelled.');
  }
  const cancellationReason = cleanText(reason, MAX_REASON_LENGTH) || (current.driver_id ? 'Cancelled by customer after a driver was assigned' : 'Cancelled by customer');
  // Simulated settlement: free until the driver starts driving; after that a flat fee.
  const fee = cancellationFeeFor(current.status, current.estimated_price);
  const method = current.payment_method || 'demo_card';
  const settlement = fee > 0
    ? { total_price: fee, payment_status: 'paid', payment_method: method, payment_reference: paymentReference('pay', method), paid_at: new Date().toISOString() }
    : {};
  const reasonWithFee = fee > 0 ? `${cancellationReason} (cancellation fee $${fee.toFixed(2)})` : cancellationReason;
  const { data, error } = await supabase.from('trips')
    .update({ status: 'cancelled', cancelled_by: customerId, cancellation_reason: reasonWithFee, ...settlement })
    .eq('id', tripId).eq('customer_id', customerId).eq('status', current.status)
    .select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(409, 'The trip changed while you were cancelling. Review it and try again.');
  await recordChangedBy(tripId, 'cancelled', customerId, reasonWithFee);
  return { trip: data, previousDriverId: current.driver_id, fee };
}

// Driver hands the job back: the trip returns to the open job board so another
// driver can take it, and the customer keeps their place instead of starting over.
export async function releaseTripByDriver(tripId, driverId, reason) {
  requireSupabase();
  const { data: current, error: readError } = await supabase.from('trips').select('id, status').eq('id', tripId).eq('driver_id', driverId).maybeSingle();
  if (readError) throw readError;
  if (!current) throw httpError(404, 'This job is not assigned to you.');
  if (!canDriverRelease(current.status)) {
    throw httpError(409, current.status === 'picked_up' ? 'The items are already picked up. Complete the delivery instead.' : 'This job can no longer be released.');
  }
  const note = cleanText(reason, MAX_REASON_LENGTH) || 'Driver released the job';
  const { data, error } = await supabase.from('trips')
    // requested_at restarts so the request-timeout clock gives the new search a full window.
    .update({ status: 'requested', requested_at: new Date().toISOString(), driver_id: null, vehicle_id: null, accepted_at: null, en_route_at: null, driver_lat: null, driver_lng: null, driver_location_updated_at: null })
    .eq('id', tripId).eq('driver_id', driverId).eq('status', current.status)
    .select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(409, 'The job changed while you were releasing it. Review it and try again.');
  await recordChangedBy(tripId, 'requested', driverId, note);
  return data;
}

export const nextTripStatus = Object.freeze({ accepted: 'en_route', en_route: 'picked_up', picked_up: 'delivered' });

export function isValidTripStatusTransition(currentStatus, nextStatus) {
  return nextTripStatus[currentStatus] === nextStatus;
}

export function isAllowedDriverTripStatus(status) {
  return Object.values(nextTripStatus).includes(status);
}

export function isValidDriverLocation(latitude, longitude) {
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
}

export async function updateTripStatus(tripId, driverId, status) {
  requireSupabase();
  const currentStatus = Object.keys(nextTripStatus).find((key) => isValidTripStatusTransition(key, status));
  if (!currentStatus) throw httpError(400, 'This trip status is not a supported driver update.');
  let settlement = {};
  if (status === 'delivered') {
    // Simulated charge: the upfront price is captured when the items are delivered.
    const { data: trip, error: readError } = await supabase.from('trips').select('estimated_price, total_price, payment_method').eq('id', tripId).eq('driver_id', driverId).maybeSingle();
    if (readError) throw readError;
    if (trip) {
      const method = trip.payment_method || 'demo_card';
      settlement = { total_price: trip.total_price ?? trip.estimated_price, payment_status: 'paid', payment_method: method, payment_reference: paymentReference('pay', method), paid_at: new Date().toISOString() };
    }
  }
  const { data, error } = await supabase.from('trips')
    .update({ status, ...settlement })
    .eq('id', tripId)
    .eq('driver_id', driverId)
    .eq('status', currentStatus)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  if (data) await recordChangedBy(tripId, status, driverId);
  return data;
}

export async function updateDriverLocation(tripId, driverId, latitude, longitude) {
  requireSupabase();
  const { data, error } = await supabase.from('trips')
    .update({ driver_lat: latitude, driver_lng: longitude, driver_location_updated_at: new Date().toISOString() })
    .eq('id', tripId)
    .eq('driver_id', driverId)
    .in('status', driverActiveStatuses)
    .select('id, customer_id, driver_lat, driver_lng, driver_location_updated_at')
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function rateTrip(tripId, customerId, score, comment) {
  requireSupabase();
  const rating = validateRating(score, comment);
  const { data: trip, error: tripError } = await supabase.from('trips').select('id, status, driver_id').eq('id', tripId).eq('customer_id', customerId).maybeSingle();
  if (tripError) throw tripError;
  if (!trip) throw httpError(404, 'Trip not found.');
  if (trip.status !== 'delivered' || !trip.driver_id) throw httpError(409, 'You can rate a driver only after the delivery is complete.');
  const { data, error } = await supabase.from('ratings')
    .insert({ trip_id: tripId, customer_id: customerId, driver_id: trip.driver_id, ...rating })
    .select('score, comment, created_at').single();
  if (error?.code === '23505') throw httpError(409, 'You already rated this trip.');
  if (error) throw error;
  return { rating: data, driverId: trip.driver_id };
}

export async function addVehicle(driverId, { type, make_model, description, color, license_plate }) {
  requireSupabase();
  const makeModel = cleanText(make_model, 120);
  if (!makeModel) throw httpError(400, 'Enter the vehicle year, make, and model.');
  const year = Number(makeModel.match(/^(19|20)\d{2}\b/)?.[0]) || null;
  const plate = cleanText(license_plate, 12)?.toUpperCase() || null;
  const { data, error } = await supabase.from('vehicles')
    .insert({ driver_id: driverId, type, make_model: makeModel, description: cleanText(description, 300), is_active: true, ...(year ? { year } : {}), ...(cleanText(color, 40) ? { color: cleanText(color, 40) } : {}), ...(plate ? { license_plate: plate } : {}) })
    .select('*').single();
  if (error) throw error;
  return data;
}

export async function setVehicleActive(driverId, vehicleId, isActive) {
  requireSupabase();
  if (!isActive) {
    const { data: inUse, error: inUseError } = await supabase.from('trips').select('id').eq('vehicle_id', vehicleId).in('status', driverActiveStatuses).limit(1).maybeSingle();
    if (inUseError) throw inUseError;
    if (inUse) throw httpError(409, 'This vehicle is on an active job. Finish the delivery before turning it off.');
  }
  const { data, error } = await supabase.from('vehicles').update({ is_active: isActive }).eq('id', vehicleId).eq('driver_id', driverId).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(404, 'Vehicle not found.');
  return data;
}

// Requests nobody accepted in time are closed so customers are not left waiting forever.
export async function expireStaleRequests(minutes = REQUEST_TIMEOUT_MINUTES) {
  requireSupabase();
  const cutoff = new Date(Date.now() - minutes * 60000).toISOString();
  const { data, error } = await supabase.from('trips')
    .update({ status: 'cancelled', cancellation_reason: `No driver accepted within ${minutes} minutes` })
    .eq('status', 'requested').is('driver_id', null).lt('requested_at', cutoff)
    .select('*');
  if (error) throw error;
  return data || [];
}
