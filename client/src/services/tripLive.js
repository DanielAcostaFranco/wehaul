// Shared helpers for live trip display (ETA, location freshness, messages).

export const ACTIVE_STATUSES = ['requested', 'accepted', 'en_route', 'picked_up'];
export const DRIVER_ACTIVE_STATUSES = ['accepted', 'en_route', 'picked_up'];
export const CUSTOMER_CANCELLABLE = ['requested', 'accepted', 'en_route'];
export const DRIVER_RELEASABLE = ['accepted', 'en_route'];
export const LOCATION_STALE_SECONDS = 60;
const CITY_AVERAGE_MPH = 25;
const ROAD_FACTOR = 1.3;

// Simulated payments (no real charges). Mirrors server/src/services/pricing.js.
export const PAYMENT_LABELS = { demo_card: 'Demo card •••• 4242', cash_demo: 'Cash (demo)' };
export const DRIVER_SHARE = 0.8;
export const paymentLabel = (method, label) => label || PAYMENT_LABELS[method] || 'Not set';
export const driverEarnings = (amount) => Math.round((Number(amount) || 0) * DRIVER_SHARE * 100) / 100;
export const PAYMENT_STATUS_LABELS = { pending: 'Not charged yet', paid: 'Paid', failed: 'Failed', refunded: 'Refunded' };

export const VEHICLE_LABELS = { small_cargo_suv: 'Cargo SUV', standard_pickup: 'Pickup truck', van_trailer: 'Van or trailer' };
export const vehicleLabel = (type) => VEHICLE_LABELS[type] || String(type || '').replaceAll('_', ' ');

export function toPoint(lat, lng) {
  const point = { lat: Number(lat), lng: Number(lng) };
  return lat != null && lng != null && Number.isFinite(point.lat) && Number.isFinite(point.lng) ? point : null;
}

export function distanceMiles(a, b) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export function tripPoints(trip) {
  return {
    pickup: toPoint(trip?.pickup_lat, trip?.pickup_lng),
    dropoff: toPoint(trip?.dropoff_lat, trip?.dropoff_lng),
    driver: toPoint(trip?.driver_lat, trip?.driver_lng),
  };
}

export function locationAgeSeconds(trip, now = Date.now()) {
  if (!trip?.driver_location_updated_at) return null;
  return Math.max(0, Math.round((now - new Date(trip.driver_location_updated_at).getTime()) / 1000));
}

// What the customer is waiting for next and roughly how long it will take.
export function liveEta(trip, now = Date.now()) {
  if (!trip || !DRIVER_ACTIVE_STATUSES.includes(trip.status)) return null;
  const { pickup, dropoff, driver } = tripPoints(trip);
  const target = trip.status === 'picked_up' ? dropoff : pickup;
  const targetLabel = trip.status === 'picked_up' ? 'drop-off' : 'pickup';
  if (!target) return null;
  if (!driver) {
    return trip.status === 'picked_up' && trip.estimated_duration_minutes ? { minutes: trip.estimated_duration_minutes, targetLabel, estimated: true } : null;
  }
  const age = locationAgeSeconds(trip, now);
  const miles = distanceMiles(driver, target) * ROAD_FACTOR;
  return { minutes: Math.max(1, Math.ceil(miles / CITY_AVERAGE_MPH * 60)), miles, targetLabel, stale: age != null && age > LOCATION_STALE_SECONDS, ageSeconds: age };
}

export function formatAge(seconds) {
  if (seconds == null) return '';
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
}

export function formatTime(value) {
  return value ? new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}

export function money(value) {
  return `$${Number(value ?? 0).toFixed(2)}`;
}

export function directionsUrl(point) {
  return point ? `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}&travelmode=driving` : null;
}

// Plain-language notice for a live trip change, from the viewer's point of view.
export function tripChangeMessage(trip, reason, role) {
  if (role === 'customer') {
    if (reason === 'accepted') return { tone: 'success', title: 'A driver accepted your trip', body: 'You can follow them on the map.' };
    if (reason === 'en_route') return { tone: 'info', title: 'Your driver is on the way', body: 'Heading to the pickup now.' };
    if (reason === 'picked_up') return { tone: 'info', title: 'Items picked up', body: 'Your haul is heading to the drop-off.' };
    if (reason === 'delivered') return { tone: 'success', title: 'Delivered', body: 'Your haul arrived. Rate your driver when you are ready.' };
    if (reason === 'released_by_driver') return { tone: 'warning', title: 'Your driver had to cancel', body: 'We put your request back on the job board for another driver.' };
    if (reason === 'expired') return { tone: 'warning', title: 'No driver accepted your request', body: trip.cancellation_reason || 'Your request was closed. You can request again.' };
    return null;
  }
  if (reason === 'cancelled_by_customer') return { tone: 'warning', title: 'The customer cancelled this job', body: 'You are free to accept another request.' };
  return null;
}

// Same rule as the API: a pickup counts if it is inside the driver's chosen radius.
export function withinServiceArea(trip, profile) {
  if (profile?.home_lat == null || profile?.home_lng == null || trip?.pickup_lat == null || trip?.pickup_lng == null) return true;
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const dLat = toRad(trip.pickup_lat - profile.home_lat);
  const dLng = toRad(trip.pickup_lng - profile.home_lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(profile.home_lat)) * Math.cos(toRad(trip.pickup_lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(a)) <= Number(profile.service_radius_miles || 25);
}

// "100, South 1st East, Rexburg, Madison County, ..." -> "100 South 1st East, Rexburg"
export function shortAddress(address = '') {
  const parts = String(address).split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1 && /^\d+[a-z]?$/i.test(parts[0])) parts.splice(0, 2, `${parts[0]} ${parts[1]}`);
  return parts.slice(0, 2).join(', ');
}
