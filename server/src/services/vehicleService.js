import supabase from '../config/supabase.js';
import { US_STATES } from './driverService.js';
import { isVehicleType } from './pricing.js';
import { cleanText } from './tripService.js';

// A driver's fleet: add, edit, turn on/off and delete vehicles.

const IN_USE_STATUSES = ['accepted', 'en_route', 'picked_up'];

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, ...(code ? { code } : {}) });
}

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Add server/.env credentials.');
}

// Pure validation so it can be unit tested. `current` is the saved vehicle when
// editing: a plate that is already on file can be changed but not removed,
// because customers use it to find the truck.
export function readVehicle(input = {}, current = null) {
  if (!isVehicleType(input.type)) throw httpError(400, 'Choose a supported vehicle type.');
  const makeModel = cleanText(input.make_model, 120);
  if (!makeModel) throw httpError(400, 'Enter the vehicle year, make, and model.');
  const plate = (cleanText(input.license_plate, 12) || '').toUpperCase().replace(/[^A-Z0-9 -]/g, '').trim();
  const plateState = (cleanText(input.plate_state, 2) || '').toUpperCase();
  if (plate && plate.replace(/[ -]/g, '').length < 2) throw httpError(400, 'Enter the full license plate.');
  if (!plate && current?.license_plate) throw httpError(400, 'Enter the license plate. Customers use it to find you.');
  if (plateState && !US_STATES.includes(plateState)) throw httpError(400, 'Choose the plate state.');
  if (plate && !plateState && current?.plate_state) throw httpError(400, 'Choose the plate state.');
  return {
    type: input.type,
    make_model: makeModel,
    year: Number(makeModel.match(/^(19|20)\d{2}\b/)?.[0]) || null,
    color: cleanText(input.color, 40),
    description: cleanText(input.description, 300),
    license_plate: plate || null,
    plate_state: plate && plateState ? plateState : null,
  };
}

async function findVehicle(driverId, vehicleId) {
  const { data, error } = await supabase.from('vehicles').select('*').eq('id', vehicleId).eq('driver_id', driverId).maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(404, 'Vehicle not found.');
  return data;
}

async function assertNotInUse(vehicleId, action) {
  const { data, error } = await supabase.from('trips').select('id').eq('vehicle_id', vehicleId).in('status', IN_USE_STATUSES).limit(1).maybeSingle();
  if (error) throw error;
  if (data) throw httpError(409, `This vehicle is on an active job. Finish the delivery before ${action}.`, 'VEHICLE_IN_USE');
}

export async function addVehicle(driverId, input) {
  requireSupabase();
  const { data, error } = await supabase.from('vehicles').insert({ ...readVehicle(input), driver_id: driverId, is_active: true }).select('*').single();
  if (error) throw error;
  return data;
}

export async function editVehicle(driverId, vehicleId, input) {
  requireSupabase();
  const value = readVehicle(input, await findVehicle(driverId, vehicleId));
  await assertNotInUse(vehicleId, 'editing it');
  const { data, error } = await supabase.from('vehicles').update(value).eq('id', vehicleId).eq('driver_id', driverId).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(404, 'Vehicle not found.');
  return data;
}

export async function setVehicleActive(driverId, vehicleId, isActive) {
  requireSupabase();
  if (!isActive) await assertNotInUse(vehicleId, 'turning it off');
  const { data, error } = await supabase.from('vehicles').update({ is_active: isActive }).eq('id', vehicleId).eq('driver_id', driverId).select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(404, 'Vehicle not found.');
  return data;
}

// Past trips stay in the history; the database only clears their vehicle.
export async function deleteVehicle(driverId, vehicleId) {
  requireSupabase();
  await findVehicle(driverId, vehicleId);
  await assertNotInUse(vehicleId, 'deleting it');
  const { error } = await supabase.from('vehicles').delete().eq('id', vehicleId).eq('driver_id', driverId);
  if (error) throw error;
}
