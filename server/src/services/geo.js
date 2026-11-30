import { isLocalDevelopment } from './emailService.js';

// Address search and reverse geocoding for the app, served through our API so
// the Geoapify key stays on the server and usage can be rate limited.
// - geoapify: production (GEOAPIFY_API_KEY). Free plan allows commercial use
//   with attribution.
// - nominatim: local development only (public OpenStreetMap server; its usage
//   policy does not allow autocomplete in a public app).
// Results use Nominatim's shape (display_name, lat, lon, address, boundingbox)
// so the client works the same with either provider.

const GEOAPIFY = 'https://api.geoapify.com/v1';
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map();

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, expose: true, ...(code ? { code } : {}) });
}

export function geoProvider(env = process.env) {
  if (env.GEOAPIFY_API_KEY) return 'geoapify';
  return isLocalDevelopment(env) ? 'nominatim' : 'none';
}

function cached(key, load) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = load().catch((error) => { cache.delete(key); throw error; });
  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return value;
}

// Geoapify result -> the Nominatim-like shape the client reads.
export function fromGeoapify(result) {
  const bbox = result.bbox;
  return {
    place_id: result.place_id,
    display_name: result.formatted,
    lat: String(result.lat),
    lon: String(result.lon),
    address: {
      house_number: result.housenumber, road: result.street, city: result.city, village: result.village,
      county: result.county, state: result.state, postcode: result.postcode, country_code: result.country_code,
    },
    ...(bbox ? { boundingbox: [bbox.lat1, bbox.lat2, bbox.lon1, bbox.lon2].map(String) } : {}),
  };
}

export function parseViewbox(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split(',').map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite)) return null;
  const [west, south, east, north] = parts;
  if (Math.abs(south) > 90 || Math.abs(north) > 90 || Math.abs(west) > 180 || Math.abs(east) > 180) return null;
  return [west, south, east, north];
}

async function getJson(url, headers = {}) {
  let response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw httpError(502, 'The address service is not responding. Try again in a moment.', 'GEO_UNAVAILABLE');
  }
  if (response.status === 429) throw httpError(503, 'The address service is busy. Try again in a minute.', 'GEO_BUSY');
  if (!response.ok) {
    console.error(`Geocoding error ${response.status} for ${url.replace(/apiKey=[^&]+/, 'apiKey=…')}`);
    throw httpError(502, 'The address service is not available right now.', 'GEO_UNAVAILABLE');
  }
  return response.json();
}

const NOMINATIM_HEADERS = { 'User-Agent': 'WeHaul-local-development/1.0' };

export async function searchPlaces(query, { limit = 5, viewbox = null, autocomplete = false } = {}) {
  const text = String(query || '').trim().slice(0, 200);
  if (text.length < 2) return [];
  const count = Math.min(Math.max(Number(limit) || 5, 1), 5);
  const provider = geoProvider();
  if (provider === 'none') throw httpError(503, 'Address search is not set up on this server yet.', 'GEO_NOT_CONFIGURED');
  const key = `s|${provider}|${autocomplete}|${count}|${viewbox?.join(',') || ''}|${text.toLowerCase()}`;
  return cached(key, async () => {
    if (provider === 'geoapify') {
      const params = new URLSearchParams({ text, filter: 'countrycode:us', format: 'json', limit: String(count), lang: 'en', apiKey: process.env.GEOAPIFY_API_KEY });
      if (viewbox) params.set('bias', `rect:${viewbox.join(',')}`);
      const body = await getJson(`${GEOAPIFY}/geocode/${autocomplete ? 'autocomplete' : 'search'}?${params}`);
      return (body.results || []).map(fromGeoapify);
    }
    const params = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', limit: String(count), countrycodes: 'us', q: text });
    if (viewbox) { params.set('viewbox', viewbox.join(',')); params.set('bounded', '0'); }
    return getJson(`${NOMINATIM}/search?${params}`, NOMINATIM_HEADERS);
  });
}

export async function reversePlace(lat, lng, { precision = 'address' } = {}) {
  const provider = geoProvider();
  if (provider === 'none') throw httpError(503, 'Address search is not set up on this server yet.', 'GEO_NOT_CONFIGURED');
  const key = `r|${provider}|${precision}|${lat.toFixed(5)}|${lng.toFixed(5)}`;
  return cached(key, async () => {
    if (provider === 'geoapify') {
      const params = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'json', lang: 'en', apiKey: process.env.GEOAPIFY_API_KEY });
      if (precision === 'city') params.set('type', 'city');
      const body = await getJson(`${GEOAPIFY}/geocode/reverse?${params}`);
      return body.results?.[0] ? fromGeoapify(body.results[0]) : null;
    }
    const zoom = precision === 'city' ? '10' : '18';
    return getJson(`${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&zoom=${zoom}&lat=${lat}&lon=${lng}`, NOMINATIM_HEADERS);
  });
}

// Map tiles are loaded by the browser, so they use a separate key that is
// locked to the site's address in the Geoapify dashboard.
export function mapTiles(env = process.env) {
  if (env.GEOAPIFY_TILE_KEY) {
    return {
      url: `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}{r}.png?apiKey=${env.GEOAPIFY_TILE_KEY}`,
      attribution: 'Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> | © <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 20,
    };
  }
  return { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors', maxZoom: 19 };
}

export function clearGeoCache() { cache.clear(); }
