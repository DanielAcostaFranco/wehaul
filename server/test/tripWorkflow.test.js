import test from 'node:test';
import assert from 'node:assert/strict';
import { isActiveTripStatus, isAllowedDriverTripStatus, isValidDriverLocation, isValidTripStatusTransition } from '../src/services/tripService.js';

test('driver can advance an accepted trip through each allowed status', () => {
  assert.equal(isValidTripStatusTransition('accepted', 'en_route'), true);
  assert.equal(isValidTripStatusTransition('en_route', 'picked_up'), true);
  assert.equal(isValidTripStatusTransition('picked_up', 'delivered'), true);
});

test('driver cannot skip, reverse, or restart a completed trip status', () => {
  assert.equal(isValidTripStatusTransition('accepted', 'picked_up'), false);
  assert.equal(isValidTripStatusTransition('en_route', 'accepted'), false);
  assert.equal(isValidTripStatusTransition('delivered', 'en_route'), false);
  assert.equal(isValidTripStatusTransition('requested', 'delivered'), false);
});

test('driver status updates accept only forward workflow states', () => {
  assert.equal(isAllowedDriverTripStatus('en_route'), true);
  assert.equal(isAllowedDriverTripStatus('picked_up'), true);
  assert.equal(isAllowedDriverTripStatus('delivered'), true);
  assert.equal(isAllowedDriverTripStatus('requested'), false);
  assert.equal(isAllowedDriverTripStatus('cancelled'), false);
});

test('driver location accepts valid geographic boundary coordinates', () => {
  assert.equal(isValidDriverLocation(0, 0), true);
  assert.equal(isValidDriverLocation(-90, -180), true);
  assert.equal(isValidDriverLocation(90, 180), true);
});

test('driver location rejects invalid or non-numeric coordinates', () => {
  assert.equal(isValidDriverLocation(-90.01, 0), false);
  assert.equal(isValidDriverLocation(0, 180.01), false);
  assert.equal(isValidDriverLocation('43.8', -111.8), false);
  assert.equal(isValidDriverLocation(Number.NaN, 0), false);
});

test('only requested or in-progress trips count against the one-active-trip limit', () => {
  for (const status of ['requested', 'accepted', 'en_route', 'picked_up']) assert.equal(isActiveTripStatus(status), true);
  for (const status of ['delivered', 'cancelled']) assert.equal(isActiveTripStatus(status), false);
});
