// Driving route lookup done on the server so distance (and therefore price)
// cannot be supplied by the browser.

const OSRM_URL = process.env.OSRM_URL || 'https://router.project-osrm.org';
const ROUTE_TIMEOUT_MS = 6000;
// Used only when the routing service is unreachable.
const FALLBACK_ROAD_FACTOR = 1.3;
const FALLBACK_AVERAGE_MPH = 30;

export function isValidPoint(point) {
  return Boolean(point)
    && Number.isFinite(point.lat) && point.lat >= -90 && point.lat <= 90
    && Number.isFinite(point.lng) && point.lng >= -180 && point.lng <= 180;
}

// WeHaul operates in the United States: lower 48, Alaska, Hawaii, Puerto Rico.
const US_AREAS = [
  { south: 24.4, north: 49.5, west: -125.0, east: -66.8 },
  { south: 51.0, north: 71.5, west: -179.9, east: -129.9 },
  { south: 18.8, north: 22.4, west: -160.4, east: -154.7 },
  { south: 17.8, north: 18.6, west: -67.4, east: -65.2 },
];
export function isInServiceCountry(point) {
  return US_AREAS.some((area) => point.lat >= area.south && point.lat <= area.north && point.lng >= area.west && point.lng <= area.east);
}

export function parsePoint(lat, lng) {
  const point = { lat: typeof lat === 'string' ? Number(lat) : lat, lng: typeof lng === 'string' ? Number(lng) : lng };
  return isValidPoint(point) ? point : null;
}

export function haversineMiles(a, b) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export function fallbackRoute(pickup, dropoff) {
  const distance = haversineMiles(pickup, dropoff) * FALLBACK_ROAD_FACTOR;
  return {
    distance_miles: Math.round(distance * 100) / 100,
    duration_minutes: Math.max(1, Math.round(distance / FALLBACK_AVERAGE_MPH * 60)),
    geometry: [[pickup.lat, pickup.lng], [dropoff.lat, dropoff.lng]],
    route_source: 'estimate',
  };
}

// Geoapify routing (production). Returns null when it is not configured so the
// caller can fall back to OSRM.
export async function geoapifyRoute(pickup, dropoff, fetchImpl = fetch, apiKey = process.env.GEOAPIFY_API_KEY) {
  if (!apiKey) return null;
  const params = new URLSearchParams({ waypoints: `${pickup.lat},${pickup.lng}|${dropoff.lat},${dropoff.lng}`, mode: 'drive', format: 'json', apiKey });
  const response = await fetchImpl(`https://api.geoapify.com/v1/routing?${params}`, { signal: AbortSignal.timeout(ROUTE_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Geoapify routing returned ${response.status}`);
  const body = await response.json();
  const route = body.results?.[0];
  if (!route) throw Object.assign(new Error('There is no driving route between these locations.'), { statusCode: 400, code: 'NO_ROUTE' });
  const geometry = (route.geometry || []).flat().map((point) => [point.lat, point.lon]);
  return {
    distance_miles: Math.round(route.distance / 1609.344 * 100) / 100,
    duration_minutes: Math.max(1, Math.round(route.time / 60)),
    geometry: geometry.length ? geometry : [[pickup.lat, pickup.lng], [dropoff.lat, dropoff.lng]],
    route_source: 'geoapify',
  };
}

export async function getDrivingRoute(pickup, dropoff, fetchImpl = fetch) {
  try {
    const route = await geoapifyRoute(pickup, dropoff, fetchImpl);
    if (route) return route;
  } catch (error) {
    if (error.code === 'NO_ROUTE') throw error;
    console.warn(`Geoapify routing unavailable, trying OSRM: ${error.message}`);
  }
  return osrmRoute(pickup, dropoff, fetchImpl);
}

async function osrmRoute(pickup, dropoff, fetchImpl = fetch) {
  const coordinates = `${pickup.lng},${pickup.lat};${dropoff.lng},${dropoff.lat}`;
  try {
    const response = await fetchImpl(`${OSRM_URL}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`, { signal: AbortSignal.timeout(ROUTE_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Routing service returned ${response.status}`);
    const result = await response.json();
    const route = result.routes?.[0];
    if (result.code === 'NoRoute' || (result.code === 'Ok' && !route)) {
      throw Object.assign(new Error('There is no driving route between these locations.'), { statusCode: 400, code: 'NO_ROUTE' });
    }
    if (!route) throw new Error('Routing service returned no route');
    return {
      distance_miles: Math.round(route.distance / 1609.344 * 100) / 100,
      duration_minutes: Math.max(1, Math.round(route.duration / 60)),
      geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      route_source: 'osrm',
    };
  } catch (error) {
    if (error.code === 'NO_ROUTE') throw error;
    console.warn(`Routing service unavailable, using straight-line estimate: ${error.message}`);
    return fallbackRoute(pickup, dropoff);
  }
}
