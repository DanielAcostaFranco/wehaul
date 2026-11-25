import test from 'node:test';
import assert from 'node:assert/strict';
import { isVehicleCompatible } from '../src/services/tripService.js';

test('accepts a vehicle when its type matches the trip requirement', () => {
  assert.equal(isVehicleCompatible('standard_pickup', 'standard_pickup'), true);
});

test('rejects a vehicle when its type does not match the trip requirement', () => {
  assert.equal(isVehicleCompatible('van_trailer', 'small_cargo_suv'), false);
});
