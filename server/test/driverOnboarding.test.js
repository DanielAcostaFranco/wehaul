import test from 'node:test';
import assert from 'node:assert/strict';
import { isOnboardingComplete, publicProfile, validateOnboarding, withinServiceArea } from '../src/services/driverService.js';

const TODAY = '2026-11-25';
const valid = () => ({
  phone: '(208) 555-0100',
  home_city: 'Rexburg, Idaho', home_lat: 43.826, home_lng: -111.789, service_radius_miles: 25,
  vehicle: { type: 'standard_pickup', make: 'Ford', model: 'F-150', year: 2019, color: 'White', license_plate: 'ab-1234', plate_state: 'id' },
  license: { number: 'ID-1234-5678', state: 'ID', expires_on: '2029-05-01' },
  agree_terms: true, background_check_consent: true,
});

test('a complete onboarding form passes and is normalized', () => {
  const { errors, value } = validateOnboarding(valid(), TODAY);
  assert.deepEqual(errors, {});
  assert.equal(value.phone, '2085550100');
  assert.equal(value.vehicle.license_plate, 'AB-1234');
  assert.equal(value.vehicle.plate_state, 'ID');
  assert.equal(value.vehicle.make_model, '2019 Ford F-150');
  assert.equal(value.profile.license_last4, '5678'); // only the last 4 are kept
  assert.equal(value.profile.license_state, 'ID');
});

test('onboarding rejects missing or bad answers with a message per field', () => {
  const input = valid();
  input.phone = '555';
  input.home_lat = 'x';
  input.service_radius_miles = 7;
  input.vehicle = { ...input.vehicle, type: 'bike', year: 1980, license_plate: '', plate_state: 'ZZ' };
  input.license = { number: '1', state: 'XX', expires_on: '2026-11-25' };
  input.agree_terms = false;
  input.background_check_consent = 'yes';
  const { errors } = validateOnboarding(input, TODAY);
  for (const field of ['phone', 'home_city', 'service_radius_miles', 'vehicle_type', 'vehicle_year', 'license_plate', 'plate_state', 'license_number', 'license_state', 'license_expires_on', 'agree_terms', 'background_check_consent']) {
    assert.ok(errors[field], `expected an error for ${field}`);
  }
  assert.match(errors.license_expires_on, /expired/);
});

test('a +1 country code is accepted and next year\'s model is allowed', () => {
  const input = valid();
  input.phone = '+1 208 555 0100';
  input.vehicle.year = 2027;
  assert.deepEqual(validateOnboarding(input, TODAY).errors, {});
});

test('service area keeps nearby pickups and hides far ones', () => {
  const profile = { home_lat: 43.826, home_lng: -111.789, service_radius_miles: 25 };
  assert.equal(withinServiceArea({ pickup_lat: 43.672, pickup_lng: -111.915 }, profile), true); // Rigby, ~12 mi
  assert.equal(withinServiceArea({ pickup_lat: 43.49, pickup_lng: -112.03 }, profile), false); // Idaho Falls, ~26 mi
  assert.equal(withinServiceArea({ pickup_lat: 40.76, pickup_lng: -111.89 }, profile), false); // Salt Lake City
  assert.equal(withinServiceArea({ pickup_lat: null, pickup_lng: null }, profile), true);
  assert.equal(withinServiceArea({ pickup_lat: 40.76, pickup_lng: -111.89 }, { service_radius_miles: 25 }), true); // no home set
});

test('profile status helpers', () => {
  assert.equal(isOnboardingComplete(null), false);
  assert.equal(isOnboardingComplete({ onboarding_completed_at: '2026-11-25T00:00:00Z' }), true);
  assert.deepEqual(publicProfile(null), { onboarding_complete: false, is_online: false });
  assert.equal(publicProfile({ is_online: true, onboarding_completed_at: 'x', home_lat: '43.8' }).home_lat, 43.8);
});

import { validateDriverSettings } from '../src/services/driverService.js';

test('drivers can change their area or license later, with the same rules', () => {
  const area = { home_city: 'Idaho Falls, Idaho', home_lat: 43.49, home_lng: -112.03, service_radius_miles: 50 };
  assert.deepEqual(validateDriverSettings(area, TODAY).changes, area);
  assert.match(validateDriverSettings({ ...area, service_radius_miles: 7 }, TODAY).error, /how far/);
  const license = { license: { number: 'AB-12 3456', state: 'id', expires_on: '2031-01-01' } };
  assert.deepEqual(validateDriverSettings(license, TODAY).changes, { license_state: 'ID', license_last4: '3456', license_expires_on: '2031-01-01' });
  assert.match(validateDriverSettings({ license: { ...license.license, expires_on: '2026-11-01' } }, TODAY).error, /expired/);
  assert.match(validateDriverSettings({}, TODAY).error, /Nothing/);
});
