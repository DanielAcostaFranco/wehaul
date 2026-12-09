import supabase from '../config/supabase.js';
import { isVehicleType } from './pricing.js';
import { haversineMiles } from './routing.js';
import { isPhoneVerified } from './phoneVerification.js';

// Driver onboarding, like Uber's: a driver tells us where they work, their
// vehicle, and their license before they can see or accept jobs, and they choose
// when they are online.

export const US_STATES = Object.freeze(['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY']);
export const SERVICE_RADII = Object.freeze([10, 25, 50]);
const OLDEST_VEHICLE_YEAR = 1995;

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Add server/.env credentials.');
}

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, ...(code ? { code } : {}) });
}

const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');

export function isOnboardingComplete(profile) {
  return Boolean(profile?.onboarding_completed_at);
}

// Pure validation so it can be unit tested. Returns { errors, value }.
// `today` is an ISO date (YYYY-MM-DD) so tests are deterministic.
export function validateOnboarding(input = {}, today = new Date().toISOString().slice(0, 10)) {
  const errors = {};
  const currentYear = Number(today.slice(0, 4));

  const phoneDigits = String(input.phone ?? '').replace(/\D/g, '');
  const phone = phoneDigits.length === 11 && phoneDigits.startsWith('1') ? phoneDigits.slice(1) : phoneDigits;
  if (phone.length !== 10) errors.phone = 'Enter a 10-digit US phone number.';

  const homeCity = text(input.home_city, 120);
  const homeLat = Number(input.home_lat);
  const homeLng = Number(input.home_lng);
  if (!homeCity) errors.home_city = 'Choose the city where you will drive.';
  else if (!Number.isFinite(homeLat) || !Number.isFinite(homeLng) || Math.abs(homeLat) > 90 || Math.abs(homeLng) > 180) errors.home_city = 'Pick your city from the suggestions or use your current location.';
  const radius = Number(input.service_radius_miles);
  if (!SERVICE_RADII.includes(radius)) errors.service_radius_miles = 'Choose how far you are willing to drive.';

  const vehicle = input.vehicle || {};
  const make = text(vehicle.make, 40);
  const model = text(vehicle.model, 40);
  const color = text(vehicle.color, 40);
  const year = Number(vehicle.year);
  const plate = text(vehicle.license_plate, 12).toUpperCase().replace(/[^A-Z0-9 -]/g, '');
  const plateState = text(vehicle.plate_state, 2).toUpperCase();
  if (!isVehicleType(vehicle.type)) errors.vehicle_type = 'Choose your vehicle type.';
  if (!make) errors.vehicle_make = 'Enter the make (for example Ford).';
  if (!model) errors.vehicle_model = 'Enter the model (for example F-150).';
  if (!Number.isInteger(year) || year < OLDEST_VEHICLE_YEAR || year > currentYear + 1) errors.vehicle_year = `Vehicles must be ${OLDEST_VEHICLE_YEAR} or newer.`;
  if (!color) errors.vehicle_color = 'Enter the vehicle color.';
  if (plate.replace(/[ -]/g, '').length < 2) errors.license_plate = 'Enter the license plate.';
  if (!US_STATES.includes(plateState)) errors.plate_state = 'Choose the plate state.';

  const license = input.license || {};
  const licenseNumber = String(license.number ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const licenseState = text(license.state, 2).toUpperCase();
  const expiresOn = String(license.expires_on ?? '');
  if (licenseNumber.length < 4 || licenseNumber.length > 20) errors.license_number = 'Enter your driver\'s license number.';
  if (!US_STATES.includes(licenseState)) errors.license_state = 'Choose the state that issued your license.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) || Number.isNaN(Date.parse(expiresOn))) errors.license_expires_on = 'Enter the expiration date.';
  else if (expiresOn <= today) errors.license_expires_on = 'Your license is expired. You need a valid license to drive.';

  if (input.agree_terms !== true) errors.agree_terms = 'Accept the driver terms to continue.';
  if (input.background_check_consent !== true) errors.background_check_consent = 'Consent to the (simulated) background check to continue.';

  return {
    errors,
    value: {
      phone,
      profile: { home_city: homeCity, home_lat: homeLat, home_lng: homeLng, service_radius_miles: radius, license_state: licenseState, license_last4: licenseNumber.slice(-4), license_expires_on: expiresOn },
      vehicle: { type: vehicle.type, year, color, license_plate: plate, plate_state: plateState, make_model: `${year} ${make} ${model}`.slice(0, 120), description: `${color} ${make} ${model}`.slice(0, 300) },
    },
  };
}

// Jobs whose pickup is inside the driver's area. Trips without coordinates stay visible.
export function withinServiceArea(trip, profile) {
  const home = { lat: Number(profile?.home_lat), lng: Number(profile?.home_lng) };
  if (!Number.isFinite(home.lat) || !Number.isFinite(home.lng) || profile?.home_lat == null) return true;
  const pickup = { lat: Number(trip.pickup_lat), lng: Number(trip.pickup_lng) };
  if (trip.pickup_lat == null || !Number.isFinite(pickup.lat) || !Number.isFinite(pickup.lng)) return true;
  return haversineMiles(home, pickup) <= Number(profile.service_radius_miles || 25);
}

export function publicProfile(profile) {
  if (!profile) return { onboarding_complete: false, is_online: false };
  return {
    home_city: profile.home_city,
    home_lat: profile.home_lat == null ? null : Number(profile.home_lat),
    home_lng: profile.home_lng == null ? null : Number(profile.home_lng),
    service_radius_miles: profile.service_radius_miles,
    license_state: profile.license_state,
    license_last4: profile.license_last4,
    license_expires_on: profile.license_expires_on,
    onboarding_complete: isOnboardingComplete(profile),
    is_online: Boolean(profile.is_online),
  };
}

export async function getPhoneStatus(userId) {
  const { data, error } = await supabase.from('users').select('phone, phone_verified_at').eq('id', userId).single();
  if (error) throw error;
  return { phone: data.phone, phone_verified: Boolean(data.phone_verified_at) };
}

export async function getDriverProfile(driverId) {
  requireSupabase();
  const { data, error } = await supabase.from('driver_profiles').select('*').eq('user_id', driverId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function completeOnboarding(driverId, input) {
  requireSupabase();
  const { errors, value } = validateOnboarding(input);
  if (Object.keys(errors).length) throw Object.assign(httpError(400, Object.values(errors)[0], 'INVALID_ONBOARDING'), { data: { errors } });

  if (!(await isPhoneVerified(driverId, value.phone))) {
    throw Object.assign(httpError(400, 'Confirm your phone number with the emailed code first.', 'PHONE_NOT_VERIFIED'), { data: { errors: { phone: 'Confirm your phone number with the emailed code first.' } } });
  }
  const now = new Date().toISOString();

  // Reuse the vehicle if this plate is already on file (e.g. onboarding resubmitted).
  const { data: existing, error: vehicleReadError } = await supabase.from('vehicles').select('id')
    .eq('driver_id', driverId).eq('license_plate', value.vehicle.license_plate).eq('plate_state', value.vehicle.plate_state).maybeSingle();
  if (vehicleReadError) throw vehicleReadError;
  const vehicleQuery = existing
    ? supabase.from('vehicles').update({ ...value.vehicle, is_active: true }).eq('id', existing.id)
    : supabase.from('vehicles').insert({ ...value.vehicle, driver_id: driverId, is_active: true });
  const { data: vehicle, error: vehicleError } = await vehicleQuery.select('*').single();
  if (vehicleError) throw vehicleError;

  const { data: profile, error: profileError } = await supabase.from('driver_profiles').upsert({
    user_id: driverId,
    ...value.profile,
    background_check_consent_at: now,
    terms_accepted_at: now,
    onboarding_completed_at: now,
    is_online: false,
    online_changed_at: now,
    updated_at: now,
  }, { onConflict: 'user_id' }).select('*').single();
  if (profileError) throw profileError;
  return { profile: publicProfile(profile), vehicle, phone: value.phone };
}

export async function setDriverOnline(driverId, online) {
  requireSupabase();
  const profile = await getDriverProfile(driverId);
  if (!isOnboardingComplete(profile)) throw httpError(403, 'Finish setting up your driver account first.', 'ONBOARDING_REQUIRED');
  if (online) {
    const { data: vehicle, error } = await supabase.from('vehicles').select('id').eq('driver_id', driverId).eq('is_active', true).limit(1).maybeSingle();
    if (error) throw error;
    if (!vehicle) throw httpError(409, 'Turn on at least one vehicle in My fleet before going online.', 'NO_ACTIVE_VEHICLE');
  }
  const now = new Date().toISOString();
  const { data, error } = await supabase.from('driver_profiles').update({ is_online: online, online_changed_at: now, updated_at: now }).eq('user_id', driverId).select('*').single();
  if (error) throw error;
  return publicProfile(data);
}

// Throws unless the driver may work right now (onboarded and online).
export async function requireReadyDriver(driverId) {
  const profile = await getDriverProfile(driverId);
  if (!isOnboardingComplete(profile)) throw httpError(403, 'Finish setting up your driver account first.', 'ONBOARDING_REQUIRED');
  if (!profile.is_online) throw httpError(409, 'Go online to accept jobs.', 'DRIVER_OFFLINE');
  return profile;
}

// Drivers update their area or license after onboarding (Account page).
export function validateDriverSettings(input = {}, today = new Date().toISOString().slice(0, 10)) {
  const changes = {};
  if (input.home_city !== undefined || input.service_radius_miles !== undefined) {
    const homeCity = text(input.home_city, 120);
    const lat = Number(input.home_lat);
    const lng = Number(input.home_lng);
    if (!homeCity || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { error: 'Pick your city from the suggestions or use your current location.' };
    if (!SERVICE_RADII.includes(Number(input.service_radius_miles))) return { error: 'Choose how far you are willing to drive.' };
    Object.assign(changes, { home_city: homeCity, home_lat: lat, home_lng: lng, service_radius_miles: Number(input.service_radius_miles) });
  }
  if (input.license !== undefined) {
    const number = String(input.license?.number ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const state = text(input.license?.state, 2).toUpperCase();
    const expiresOn = String(input.license?.expires_on ?? '');
    if (number.length < 4 || number.length > 20) return { error: "Enter your driver's license number." };
    if (!US_STATES.includes(state)) return { error: 'Choose the state that issued your license.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) || Number.isNaN(Date.parse(expiresOn))) return { error: 'Enter the expiration date.' };
    if (expiresOn <= today) return { error: 'This license is expired. You need a valid license to drive.' };
    Object.assign(changes, { license_state: state, license_last4: number.slice(-4), license_expires_on: expiresOn });
  }
  if (!Object.keys(changes).length) return { error: 'Nothing to update.' };
  return { changes };
}

export async function updateDriverSettings(driverId, input) {
  requireSupabase();
  const profile = await getDriverProfile(driverId);
  if (!isOnboardingComplete(profile)) throw httpError(403, 'Finish setting up your driver account first.', 'ONBOARDING_REQUIRED');
  const { error: problem, changes } = validateDriverSettings(input);
  if (problem) throw httpError(400, problem);
  const { data, error } = await supabase.from('driver_profiles').update({ ...changes, updated_at: new Date().toISOString() }).eq('user_id', driverId).select('*').single();
  if (error) throw error;
  return publicProfile(data);
}
