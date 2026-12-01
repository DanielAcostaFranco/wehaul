// Server-side pricing. The client only displays quotes; every trip price is
// recalculated here so a customer cannot change the price from the browser.

export const VEHICLE_RATES = Object.freeze({
  small_cargo_suv: Object.freeze({ label: 'Cargo SUV', capacity: 'Boxes, chairs, small furniture', base: 19, perMile: 1.5, perMinute: 0.25, minimum: 25 }),
  standard_pickup: Object.freeze({ label: 'Pickup truck', capacity: 'Couches, appliances, mattresses', base: 28.5, perMile: 1.75, perMinute: 0.3, minimum: 35 }),
  van_trailer: Object.freeze({ label: 'Van or trailer', capacity: 'Multiple large items, small moves', base: 42, perMile: 2.25, perMinute: 0.4, minimum: 55 }),
});

export const MIN_TRIP_MILES = 0.1;
export const MAX_TRIP_MILES = 100;
// A quote shown to the customer is honored only if the recalculated price
// stays within this many dollars (routes can change slightly between calls).
export const PRICE_TOLERANCE = 0.5;

// Simulated payments: nothing is charged for real. These rules mirror how
// ride-hailing apps settle a trip so the demo behaves like the real thing.
export const PAYMENT_METHODS = Object.freeze({ demo_card: 'Demo card •••• 4242', cash_demo: 'Cash (demo)' });
export const CANCELLATION_FEE = 10; // charged only once the driver is already driving to the pickup
export const DRIVER_SHARE = 0.8; // driver keeps 80% of what the customer pays

export function isPaymentMethod(method) {
  return Object.hasOwn(PAYMENT_METHODS, method);
}

export function cancellationFeeFor(status, price) {
  return status === 'en_route' ? roundMoney(Math.min(CANCELLATION_FEE, Number(price) || CANCELLATION_FEE)) : 0;
}

export function driverEarnings(amount) {
  return roundMoney((Number(amount) || 0) * DRIVER_SHARE);
}

export function paymentReference(kind, method) {
  const prefix = kind === 'auth' ? 'SIM-AUTH' : method === 'cash_demo' ? 'SIM-CASH' : 'SIM-PAY';
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function isVehicleType(type) {
  return Object.hasOwn(VEHICLE_RATES, type);
}

export function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

export function priceFor(vehicleType, distanceMiles, durationMinutes) {
  const rate = VEHICLE_RATES[vehicleType];
  if (!rate) throw Object.assign(new Error('The selected vehicle type is not valid.'), { statusCode: 400 });
  if (!Number.isFinite(distanceMiles) || distanceMiles < 0 || !Number.isFinite(durationMinutes) || durationMinutes < 0) {
    throw Object.assign(new Error('A valid route distance and duration are required.'), { statusCode: 400 });
  }
  const raw = rate.base + rate.perMile * distanceMiles + rate.perMinute * durationMinutes;
  return roundMoney(Math.max(rate.minimum, raw));
}

// Extras, like Lugg: carrying items up or down stairs without an elevator, and a
// hand loading/unloading. Same for every vehicle type.
export const STAIRS_FEE_PER_FLIGHT = 5;
export const MAX_STAIRS = 10;
export const HELP_FEE = 20;

// Reads the extras from a request body. Throws a 400 on bad values.
export function readExtras(body = {}) {
  const flights = (value, label) => {
    const number = value === undefined || value === null || value === '' ? 0 : Number(value);
    if (!Number.isInteger(number) || number < 0 || number > MAX_STAIRS) throw Object.assign(new Error(`${label} must be between 0 and ${MAX_STAIRS} flights of stairs.`), { statusCode: 400 });
    return number;
  };
  return {
    pickup_stairs: flights(body.pickup_stairs, 'Pickup stairs'),
    pickup_elevator: body.pickup_elevator === true,
    dropoff_stairs: flights(body.dropoff_stairs, 'Drop-off stairs'),
    dropoff_elevator: body.dropoff_elevator === true,
    needs_help: body.needs_help === true,
  };
}

export function extrasPrice(extras = {}) {
  const stairs = (extras.pickup_elevator ? 0 : extras.pickup_stairs || 0) + (extras.dropoff_elevator ? 0 : extras.dropoff_stairs || 0);
  return roundMoney(stairs * STAIRS_FEE_PER_FLIGHT + (extras.needs_help ? HELP_FEE : 0));
}

export function quoteOptions(distanceMiles, durationMinutes, extras = {}) {
  const extra = extrasPrice(extras);
  return Object.entries(VEHICLE_RATES).map(([vehicle_type, rate]) => ({
    vehicle_type,
    label: rate.label,
    capacity: rate.capacity,
    base_price: priceFor(vehicle_type, distanceMiles, durationMinutes),
    extras_price: extra,
    price: roundMoney(priceFor(vehicle_type, distanceMiles, durationMinutes) + extra),
  }));
}

export function validateTripDistance(distanceMiles) {
  if (distanceMiles < MIN_TRIP_MILES) {
    throw Object.assign(new Error('Pickup and drop-off are too close together. Choose two different locations.'), { statusCode: 400, code: 'TRIP_TOO_SHORT' });
  }
  if (distanceMiles > MAX_TRIP_MILES) {
    throw Object.assign(new Error(`WeHaul currently handles local trips up to ${MAX_TRIP_MILES} miles.`), { statusCode: 400, code: 'TRIP_TOO_LONG' });
  }
}

export function priceMatchesQuote(serverPrice, quotedPrice) {
  if (quotedPrice == null) return true;
  const quoted = Number(quotedPrice);
  return Number.isFinite(quoted) && Math.abs(serverPrice - quoted) <= PRICE_TOLERANCE;
}
