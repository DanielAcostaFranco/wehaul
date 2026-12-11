import {
  acceptTrip, cancelTripByCustomer, cleanText, createTrip, getAvailableTrips, getTripDetails, getTrips, getVehicles,
  isAllowedDriverTripStatus, isValidDriverLocation, rateTrip, releaseTripByDriver, updateDriverLocation, updateTripStatus,
} from '../services/tripService.js';
import { addVehicle, deleteVehicle, editVehicle, setVehicleActive } from '../services/vehicleService.js';
import { cardLabel, findCard, isExpired } from '../services/paymentCards.js';
import { CANCELLATION_FEE, DRIVER_SHARE, HELP_FEE, STAIRS_FEE_PER_FLIGHT, extrasPrice, isPaymentMethod, isVehicleType, paymentReference, priceFor, priceMatchesQuote, quoteOptions, readExtras, roundMoney, validateTripDistance } from '../services/pricing.js';
import { uploadTripPhoto, validatePhotoPaths } from '../services/photos.js';
import { notifyRating } from '../services/notifications.js';
import { getDrivingRoute, isInServiceCountry, parsePoint } from '../services/routing.js';
import { publishDriverLocation, publishToUser, publishTripChange, subscribe } from '../services/realtime.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import supabase from '../config/supabase.js';
import { getDriverProfile, isOnboardingComplete, requireReadyDriver, withinServiceArea } from '../services/driverService.js';

const MAX_ADDRESS_LENGTH = 300;
const isUuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function badRequest(response, error) {
  return response.status(400).json({ error });
}

function readRoutePoints(body) {
  const pickup = parsePoint(body.pickup_lat, body.pickup_lng);
  const dropoff = parsePoint(body.dropoff_lat, body.dropoff_lng);
  return { pickup, dropoff };
}

async function buildQuote(pickup, dropoff, extras = {}) {
  if (!isInServiceCountry(pickup) || !isInServiceCountry(dropoff)) {
    throw Object.assign(new Error('WeHaul is available in the United States only.'), { statusCode: 400, code: 'OUTSIDE_SERVICE_AREA' });
  }
  const route = await getDrivingRoute(pickup, dropoff);
  validateTripDistance(route.distance_miles);
  return { ...route, options: quoteOptions(route.distance_miles, route.duration_minutes, extras), extras: { ...extras, price: extrasPrice(extras), stairs_fee_per_flight: STAIRS_FEE_PER_FLIGHT, help_fee: HELP_FEE }, cancellation_fee: CANCELLATION_FEE, driver_share: DRIVER_SHARE };
}

export function validateTripId(request, response, next, tripId) {
  if (!isUuid(tripId)) return response.status(404).json({ error: 'Trip not found.' });
  return next();
}

export async function listTrips(request, response, next) {
  try { response.json({ data: await getTrips(request.user.sub, request.user.role) }); } catch (error) { next(error); }
}

export async function showTrip(request, response, next) {
  try { response.json({ data: await getTripDetails(request.params.tripId, request.user) }); } catch (error) { next(error); }
}

export async function listVehicles(request, response, next) {
  try { response.json({ data: await getVehicles(request.user.sub) }); } catch (error) { next(error); }
}

export async function createVehicle(request, response, next) {
  try {
    response.status(201).json({ data: await addVehicle(request.user.sub, request.body) });
  } catch (error) { next(error); }
}

// { is_active } turns a vehicle on or off; any other body edits its details.
export async function updateVehicle(request, response, next) {
  try {
    if (!isUuid(request.params.vehicleId)) return response.status(404).json({ error: 'Vehicle not found.' });
    const { is_active: isActive } = request.body || {};
    if (isActive === undefined) return response.json({ data: await editVehicle(request.user.sub, request.params.vehicleId, request.body) });
    if (typeof isActive !== 'boolean') return badRequest(response, 'is_active must be true or false.');
    response.json({ data: await setVehicleActive(request.user.sub, request.params.vehicleId, isActive) });
  } catch (error) { next(error); }
}

export async function removeVehicle(request, response, next) {
  try {
    if (!isUuid(request.params.vehicleId)) return response.status(404).json({ error: 'Vehicle not found.' });
    await deleteVehicle(request.user.sub, request.params.vehicleId);
    response.status(204).end();
  } catch (error) { next(error); }
}

export async function quoteTrip(request, response, next) {
  try {
    const { pickup, dropoff } = readRoutePoints(request.body);
    if (!pickup || !dropoff) return badRequest(response, 'Choose a pickup and drop-off location on the map.');
    response.json({ data: await buildQuote(pickup, dropoff, readExtras(request.body)) });
  } catch (error) { next(error); }
}

export async function addTrip(request, response, next) {
  try {
    const pickupAddress = cleanText(request.body.pickup_address, MAX_ADDRESS_LENGTH);
    const dropoffAddress = cleanText(request.body.dropoff_address, MAX_ADDRESS_LENGTH);
    const { vehicle_type, quoted_price } = request.body;
    const paymentMethod = request.body.payment_method ?? 'demo_card';
    if (!pickupAddress || !dropoffAddress || !vehicle_type) {
      return badRequest(response, 'pickup_address, dropoff_address, and vehicle_type are required.');
    }
    if (!isVehicleType(vehicle_type)) return badRequest(response, 'The selected vehicle type is not valid.');
    if (!isPaymentMethod(paymentMethod)) return badRequest(response, 'Choose a payment method: demo card or cash.');
    // A saved demo card (Account > Payment). Without one, the built-in demo card is used.
    let paymentLabel = null;
    if (paymentMethod === 'demo_card' && request.body.payment_card_id) {
      const card = await findCard(request.user.sub, request.body.payment_card_id);
      if (isExpired(card)) return badRequest(response, 'That card has expired. Choose another payment method.');
      paymentLabel = cardLabel(card);
    }
    const { pickup, dropoff } = readRoutePoints(request.body);
    if (!pickup || !dropoff) return badRequest(response, 'Choose a pickup and drop-off location on the map.');
    // Like Uber: the driver must be able to call the customer.
    const { data: me, error: meError } = await supabase.from('users').select('phone, phone_verified_at').eq('id', request.user.sub).single();
    if (meError) throw meError;
    if (!me.phone || !me.phone_verified_at) return response.status(400).json({ error: 'Add your phone number so your driver can reach you.', code: 'PHONE_REQUIRED' });
    const itemsDescription = cleanText(request.body.items_description, 500);
    if (!itemsDescription || itemsDescription.length < 3) return badRequest(response, 'Tell the driver what you need moved.');
    const extras = readExtras(request.body);
    const photoPaths = validatePhotoPaths(request.user.sub, request.body.photo_paths);

    // Distance, duration, and price always come from the server, never from the request body.
    const quote = await buildQuote(pickup, dropoff, extras);
    const extra = extrasPrice(extras);
    const price = roundMoney(priceFor(vehicle_type, quote.distance_miles, quote.duration_minutes) + extra);
    if (!priceMatchesQuote(price, quoted_price)) {
      return response.status(409).json({ error: `The price changed to $${price.toFixed(2)} because the route was updated. Review it and confirm again.`, code: 'PRICE_CHANGED', data: quote });
    }

    const trip = await createTrip({
      customer_id: request.user.sub,
      pickup_address: pickupAddress,
      dropoff_address: dropoffAddress,
      vehicle_type,
      pickup_lat: pickup.lat, pickup_lng: pickup.lng, dropoff_lat: dropoff.lat, dropoff_lng: dropoff.lng,
      distance_miles: quote.distance_miles,
      estimated_duration_minutes: quote.duration_minutes,
      estimated_price: price,
      total_price: price,
      extras_price: extra,
      items_description: itemsDescription,
      driver_notes: cleanText(request.body.driver_notes, 500),
      photo_paths: photoPaths,
      ...extras,
      status: 'requested',
      // Simulated authorization: no money moves; the price is "captured" on delivery.
      payment_status: 'pending',
      payment_method: paymentMethod,
      payment_reference: paymentReference('auth', paymentMethod),
      ...(paymentLabel ? { payment_label: paymentLabel } : {}),
    });
    publishTripChange(trip);
    return response.status(201).json({ data: trip });
  } catch (error) { return next(error); }
}

// POST /api/trips/photos (raw image body) -> { path, url } to attach when requesting
export async function uploadPhoto(request, response, next) {
  try { response.status(201).json({ data: await uploadTripPhoto(request.user.sub, request.body) }); } catch (error) { next(error); }
}

// Drivers only see the job board once they are set up, online, and only for
// pickups inside the area they chose.
export async function listAvailableTrips(request, response, next) {
  try {
    const profile = await getDriverProfile(request.user.sub);
    if (!isOnboardingComplete(profile)) return response.status(403).json({ error: 'Finish setting up your driver account first.', code: 'ONBOARDING_REQUIRED' });
    if (!profile.is_online) return response.json({ data: [], meta: { online: false } });
    const trips = (await getAvailableTrips()).filter((trip) => withinServiceArea(trip, profile));
    return response.json({ data: trips, meta: { online: true } });
  } catch (error) { return next(error); }
}

export async function acceptTripRequest(request, response, next) {
  try {
    const { vehicle_id } = request.body;
    if (!isUuid(vehicle_id)) return badRequest(response, 'vehicle_id is required.');
    await requireReadyDriver(request.user.sub);
    const trip = await acceptTrip(request.params.tripId, request.user.sub, vehicle_id);
    publishTripChange(trip, { reason: 'accepted' });
    return response.json({ data: trip });
  } catch (error) { return next(error); }
}

// One cancel endpoint for both roles: a customer cancels the trip; a driver
// releases it back to the job board so the customer still gets a hauler.
export async function cancelTripRequest(request, response, next) {
  try {
    const { reason } = request.body || {};
    if (request.user.role === 'customer') {
      const { trip, previousDriverId } = await cancelTripByCustomer(request.params.tripId, request.user.sub, reason);
      publishTripChange(trip, { previousDriverId, reason: 'cancelled_by_customer' });
      return response.json({ data: trip });
    }
    const trip = await releaseTripByDriver(request.params.tripId, request.user.sub, reason);
    publishTripChange(trip, { previousDriverId: request.user.sub, reason: 'released_by_driver' });
    return response.json({ data: trip });
  } catch (error) { return next(error); }
}

export async function updateTripStatusRequest(request, response, next) {
  try {
    if (!isAllowedDriverTripStatus(request.body.status)) return badRequest(response, 'The requested trip status is not valid.');
    const trip = await updateTripStatus(request.params.tripId, request.user.sub, request.body.status);
    if (!trip) return response.status(409).json({ error: 'This trip is no longer at the expected status or is not assigned to you.' });
    publishTripChange(trip, { reason: trip.status });
    return response.json({ data: trip });
  } catch (error) { return next(error); }
}

export async function updateDriverLocationRequest(request, response, next) {
  try {
    const { latitude, longitude } = request.body;
    if (!isValidDriverLocation(latitude, longitude)) return badRequest(response, 'A valid latitude and longitude are required.');
    const trip = await updateDriverLocation(request.params.tripId, request.user.sub, latitude, longitude);
    if (!trip) return response.status(409).json({ error: 'Location sharing is available only for your active trips.' });
    publishDriverLocation(trip);
    return response.json({ data: trip });
  } catch (error) { return next(error); }
}

export async function rateTripRequest(request, response, next) {
  try {
    const { rating, driverId } = await rateTrip(request.params.tripId, request.user.sub, request.body.score, request.body.comment);
    publishToUser(driverId, 'trip.rated', { trip_id: request.params.tripId, score: rating.score });
    notifyRating(driverId, rating.score);
    return response.status(201).json({ data: rating });
  } catch (error) { return next(error); }
}

export function streamEvents(request, response) {
  subscribe(request.user, request, response);
}

export const requireCustomer = [requireAuth, requireRole('customer')];
export const requireDriver = [requireAuth, requireRole('driver')];
export const requireCustomerOrDriver = [requireAuth, requireRole('customer', 'driver')];
