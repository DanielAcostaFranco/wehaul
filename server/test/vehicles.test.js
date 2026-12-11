import test from 'node:test';
import assert from 'node:assert/strict';
import { readVehicle } from '../src/services/vehicleService.js';

const truck = { type: 'standard_pickup', make_model: ' 2019  Ford F-150 ', color: 'White', license_plate: 'ab-1234', plate_state: 'id', description: '' };

test('vehicle details are tidied before saving', () => {
  assert.deepEqual(readVehicle(truck), {
    type: 'standard_pickup', make_model: '2019 Ford F-150', year: 2019, color: 'White', description: null, license_plate: 'AB-1234', plate_state: 'ID',
  });
});

test('vehicle details reject a bad type, model, plate or state', () => {
  assert.throws(() => readVehicle({ ...truck, type: 'bike' }), /vehicle type/);
  assert.throws(() => readVehicle({ ...truck, make_model: '  ' }), /year, make, and model/);
  assert.throws(() => readVehicle({ ...truck, license_plate: '-1' }), /full license plate/);
  assert.throws(() => readVehicle({ ...truck, plate_state: 'ZZ' }), /plate state/);
});

test('a saved plate can be changed but not removed', () => {
  const saved = { license_plate: 'AB-1234', plate_state: 'ID' };
  assert.equal(readVehicle({ ...truck, license_plate: 'xyz 9' }, saved).license_plate, 'XYZ 9');
  assert.throws(() => readVehicle({ ...truck, license_plate: '' }, saved), /license plate/);
  assert.equal(readVehicle({ ...truck, license_plate: '', plate_state: '' }).license_plate, null);
});

test('only the fields a driver may change are read', () => {
  const value = readVehicle({ ...truck, driver_id: 'someone-else', id: 'x', is_active: true });
  assert.equal('driver_id' in value || 'id' in value || 'is_active' in value, false);
});
