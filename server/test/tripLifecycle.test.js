import test from 'node:test';
import assert from 'node:assert/strict';
import { CANCELLATION_FEE, cancellationFeeFor, driverEarnings, isPaymentMethod, paymentReference, MAX_TRIP_MILES, priceFor, priceMatchesQuote, quoteOptions, validateTripDistance, VEHICLE_RATES } from '../src/services/pricing.js';
import { fallbackRoute, getDrivingRoute, haversineMiles, parsePoint } from '../src/services/routing.js';
import { jobBoardView, tripAudience } from '../src/services/realtime.js';
import { canCustomerCancel, canDriverRelease, cleanText, validateRating } from '../src/services/tripService.js';

test('price grows with distance and time and never drops below the vehicle minimum', () => {
  assert.equal(priceFor('standard_pickup', 0.2, 1), VEHICLE_RATES.standard_pickup.minimum);
  const short = priceFor('standard_pickup', 5, 12);
  const long = priceFor('standard_pickup', 20, 40);
  assert.ok(long > short);
  assert.equal(short, 28.5 + 1.75 * 5 + 0.3 * 12);
});

test('bigger vehicles cost more for the same route', () => {
  const [suv, pickup, van] = quoteOptions(10, 25).map((option) => option.price);
  assert.ok(suv < pickup && pickup < van);
});

test('pricing rejects unknown vehicles and invalid numbers', () => {
  assert.throws(() => priceFor('helicopter', 5, 5), /vehicle type/);
  assert.throws(() => priceFor('van_trailer', Number.NaN, 5), /distance/);
  assert.throws(() => priceFor('van_trailer', -1, 5), /distance/);
});

test('trip distance must be local and not zero', () => {
  assert.throws(() => validateTripDistance(0.01), /too close/);
  assert.throws(() => validateTripDistance(MAX_TRIP_MILES + 1), /local trips/);
  assert.doesNotThrow(() => validateTripDistance(12));
});

test('a quoted price is honored only when the server price still matches it', () => {
  assert.equal(priceMatchesQuote(40, 40.3), true);
  assert.equal(priceMatchesQuote(40, 45), false);
  assert.equal(priceMatchesQuote(40, 'abc'), false);
  assert.equal(priceMatchesQuote(40, undefined), true);
});

test('route points accept numeric strings but reject out-of-range coordinates', () => {
  assert.deepEqual(parsePoint('43.82', '-111.79'), { lat: 43.82, lng: -111.79 });
  assert.equal(parsePoint(91, 0), null);
  assert.equal(parsePoint(null, 0), null);
  assert.equal(parsePoint('north', 0), null);
});

test('server route falls back to a road estimate when the routing service fails', async () => {
  const pickup = { lat: 43.8231, lng: -111.7924 };
  const dropoff = { lat: 43.4927, lng: -112.0408 };
  const route = await getDrivingRoute(pickup, dropoff, async () => { throw new Error('offline'); });
  assert.equal(route.route_source, 'estimate');
  assert.ok(route.distance_miles > haversineMiles(pickup, dropoff));
  assert.deepEqual(route, fallbackRoute(pickup, dropoff));
});

test('server route reports when there is no driving route at all', async () => {
  const noRoute = async () => ({ ok: true, json: async () => ({ code: 'NoRoute', routes: [] }) });
  await assert.rejects(getDrivingRoute({ lat: 21.3, lng: -157.8 }, { lat: 34.05, lng: -118.24 }, noRoute), /no driving route/);
});

test('server route uses the routing service distance in miles', async () => {
  const osrm = async () => ({ ok: true, json: async () => ({ code: 'Ok', routes: [{ distance: 16093.44, duration: 900, geometry: { coordinates: [[-111.79, 43.82], [-111.7, 43.7]] } }] }) });
  const route = await getDrivingRoute({ lat: 43.82, lng: -111.79 }, { lat: 43.7, lng: -111.7 }, osrm);
  assert.equal(route.distance_miles, 10);
  assert.equal(route.duration_minutes, 15);
  assert.deepEqual(route.geometry[0], [43.82, -111.79]);
});

test('customers can cancel until pickup; drivers can release a job until pickup', () => {
  for (const status of ['requested', 'accepted', 'en_route']) assert.equal(canCustomerCancel(status), true);
  for (const status of ['picked_up', 'delivered', 'cancelled']) assert.equal(canCustomerCancel(status), false);
  for (const status of ['accepted', 'en_route']) assert.equal(canDriverRelease(status), true);
  for (const status of ['requested', 'picked_up', 'delivered', 'cancelled']) assert.equal(canDriverRelease(status), false);
});

test('real-time updates go to the customer, the driver, and the released driver', () => {
  const trip = { id: 't1', customer_id: 'c1', driver_id: 'd1', status: 'en_route' };
  assert.deepEqual(tripAudience(trip).users.sort(), ['c1', 'd1']);
  assert.equal(tripAudience(trip).openJob, false);
  const released = { id: 't1', customer_id: 'c1', driver_id: null, status: 'requested' };
  const audience = tripAudience(released, 'd1');
  assert.deepEqual(audience.users.sort(), ['c1', 'd1']);
  assert.equal(audience.openJob, true);
});

test('the job board broadcast hides live location and private fields', () => {
  const view = jobBoardView({ id: 't1', driver_lat: 1, driver_lng: 2, driver_location_updated_at: 'x', cancelled_by: 'c1', pickup_address: 'A' });
  assert.deepEqual(view, { id: 't1', pickup_address: 'A' });
});

test('ratings must be 1 to 5 whole stars with a trimmed comment', () => {
  assert.deepEqual(validateRating(5, '  Great   driver '), { score: 5, comment: 'Great driver' });
  assert.deepEqual(validateRating(3), { score: 3, comment: null });
  assert.throws(() => validateRating(0), /1 to 5/);
  assert.throws(() => validateRating(4.5), /1 to 5/);
  assert.throws(() => validateRating('5'), /1 to 5/);
  assert.throws(() => validateRating(5, 42), /text/);
});

test('simulated payments: cancelling is free until the driver is driving to pickup', () => {
  assert.equal(cancellationFeeFor('requested', 40), 0);
  assert.equal(cancellationFeeFor('accepted', 40), 0);
  assert.equal(cancellationFeeFor('en_route', 40), CANCELLATION_FEE);
  assert.equal(cancellationFeeFor('en_route', 6), 6); // never more than the trip itself
});

test('simulated payments: driver earnings, methods, and references', () => {
  assert.equal(driverEarnings(50), 40);
  assert.equal(driverEarnings(36.15), 28.92);
  assert.equal(driverEarnings(null), 0);
  assert.equal(isPaymentMethod('demo_card'), true);
  assert.equal(isPaymentMethod('cash_demo'), true);
  assert.equal(isPaymentMethod('visa'), false);
  assert.match(paymentReference('auth', 'demo_card'), /^SIM-AUTH-[A-Z0-9]+$/);
  assert.match(paymentReference('pay', 'demo_card'), /^SIM-PAY-[A-Z0-9]+$/);
  assert.match(paymentReference('pay', 'cash_demo'), /^SIM-CASH-[A-Z0-9]+$/);
  assert.ok(paymentReference('pay', 'demo_card').length <= 100);
});

test('free text is trimmed, collapsed, and length limited', () => {
  assert.equal(cleanText('  a   b  ', 10), 'a b');
  assert.equal(cleanText('   ', 10), null);
  assert.equal(cleanText(7, 10), null);
  assert.equal(cleanText('abcdef', 3), 'abc');
});

import { isInServiceCountry } from '../src/services/routing.js';

test('quotes are limited to the United States', () => {
  assert.equal(isInServiceCountry({ lat: 43.826, lng: -111.789 }), true); // Rexburg, ID
  assert.equal(isInServiceCountry({ lat: 61.218, lng: -149.9 }), true); // Anchorage
  assert.equal(isInServiceCountry({ lat: 21.3, lng: -157.86 }), true); // Honolulu
  assert.equal(isInServiceCountry({ lat: 51.5, lng: -0.12 }), false); // London
  assert.equal(isInServiceCountry({ lat: 19.43, lng: -99.13 }), false); // Mexico City
});
