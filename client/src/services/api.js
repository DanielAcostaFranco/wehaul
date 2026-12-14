// Same-origin by default: the Vite dev server proxies /api to the Express API,
// which lets phones on the local network use the app too.
const API_URL = import.meta.env.VITE_API_BASE_URL || '/api';

function getToken() {
  return localStorage.getItem('wehaul_token') || sessionStorage.getItem('wehaul_token');
}

export class ApiError extends Error {
  constructor(message, { status, code, data } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const token = getToken();
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) } });
  } catch (error) {
    // A search the app cancelled on purpose (the user kept typing or picked a
    // suggestion) is not a connection problem; callers ignore AbortError.
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Could not reach WeHaul. Check your connection and try again.', { status: 0, code: 'OFFLINE' });
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(body.error || 'The request failed.', { status: response.status, code: body.code, data: body.data });
  return body;
}

const post = (path, payload) => request(path, { method: 'POST', body: JSON.stringify(payload ?? {}) });
const patch = (path, payload) => request(path, { method: 'PATCH', body: JSON.stringify(payload ?? {}) });

export function getHealth() { return request('/health'); }
export function getTrips() { return request('/trips'); }
export function getTrip(tripId) { return request(`/trips/${tripId}`); }
export function getVehicles() { return request('/trips/vehicles'); }
export function addVehicle(payload) { return post('/trips/vehicles', payload); }
export function setVehicleActive(vehicleId, is_active) { return patch(`/trips/vehicles/${vehicleId}`, { is_active }); }
export function editVehicle(vehicleId, payload) { return patch(`/trips/vehicles/${vehicleId}`, payload); }
export function deleteVehicle(vehicleId) { return request(`/trips/vehicles/${vehicleId}`, { method: 'DELETE' }); }
export function quoteTrip(pickup, dropoff, extras = {}) { return post('/trips/quote', { pickup_lat: pickup.lat, pickup_lng: pickup.lng, dropoff_lat: dropoff.lat, dropoff_lng: dropoff.lng, ...extras }); }
// Uploads one (already shrunk) photo as raw bytes. Returns { path, url }.
export async function uploadTripPhoto(blob) {
  let response;
  try {
    response = await fetch(`${API_URL}/trips/photos`, { method: 'POST', headers: { 'Content-Type': blob.type || 'image/jpeg', Authorization: `Bearer ${getToken()}` }, body: blob });
  } catch {
    throw new ApiError('Could not reach WeHaul. Check your connection and try again.', { status: 0, code: 'OFFLINE' });
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(body.error || 'The photo could not be uploaded.', { status: response.status, code: body.code });
  return body.data;
}
export function createTrip(payload) { return post('/trips', payload); }
export function registerUser(payload) { return post('/auth/register', payload); }
export function loginUser(payload) { return post('/auth/login', payload); }
export function getDriverProfile() { return request('/driver/profile'); }
export function submitDriverOnboarding(payload) { return post('/driver/onboarding', payload); }
export function setDriverOnline(online) { return patch('/driver/status', { online }); }
export function startPhoneVerification(phone) { return post('/auth/phone/start', { phone }); }
export function checkPhoneVerification(phone, code) { return post('/auth/phone/check', { phone, code }); }
// Address search goes through our API (Geoapify in production). Results keep
// Nominatim's shape: { place_id, display_name, lat, lon, address, boundingbox }.
export async function geoSearch(query, { limit = 5, viewbox = null, autocomplete = false, signal } = {}) {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  if (viewbox?.length === 4) params.set('viewbox', viewbox.join(','));
  if (autocomplete) params.set('autocomplete', '1');
  return (await request(`/geo/search?${params}`, { signal })).data || [];
}
export async function geoReverse(lat, lng, { precision = 'address', signal } = {}) {
  return (await request(`/geo/reverse?lat=${lat}&lng=${lng}&precision=${precision}`, { signal })).data;
}
let tilesPromise = null;
export function getMapTiles() {
  tilesPromise ||= request('/geo/config').then((result) => result.data.tiles).catch(() => { tilesPromise = null; return null; });
  return tilesPromise;
}
export function updateAccount(payload) { return patch('/account', payload); }
export function changePassword(payload) { return post('/account/password', payload); }
export function requestEmailChange(payload) { return post('/account/email', payload); }
export function confirmEmailChange(token) { return post('/account/email/confirm', { token }); }
export function deleteAccount(payload) { return post('/account/delete', payload); }
export function getCards() { return request('/account/cards'); }
export function addCard(card) { return post('/account/cards', card); }
export function setDefaultCard(cardId) { return post(`/account/cards/${cardId}/default`, {}); }
export function removeCard(cardId) { return request(`/account/cards/${cardId}`, { method: 'DELETE' }); }
export function updateDriverSettings(payload) { return patch('/driver/profile', payload); }
const query = (params) => new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value != null)).toString();
export function getAdminStats() { return request('/admin/stats'); }
export function getAdminUsers(params = {}) { return request(`/admin/users?${query(params)}`); }
export function adminSetUserActive(userId, is_active) { return patch(`/admin/users/${userId}`, { is_active }); }
export function getAdminTrips(params = {}) { return request(`/admin/trips?${query(params)}`); }
export function adminCancelTrip(tripId, reason) { return post(`/admin/trips/${tripId}/cancel`, { reason }); }
export function getPushConfig() { return request('/push/config'); }
export function subscribePush(subscription) { return post('/push/subscribe', { subscription }); }
export function unsubscribePush(endpoint) { return post('/push/unsubscribe', { endpoint }); }
export function getMe() { return request('/auth/me'); }
export function requestPasswordReset(email) { return post('/auth/password/forgot', { email }); }
export function resetPassword(token, password) { return post('/auth/password/reset', { token, password }); }
export function resendVerificationEmail() { return post('/auth/email/send', {}); }
export function verifyEmail(token) { return post('/auth/email/verify', { token }); }
export function getAuthConfig() { return request('/auth/config'); }
export function googleSignIn(credential, role) { return post('/auth/google', { credential, ...(role ? { role } : {}) }); }
export function getAvailableTrips() { return request('/trips/available'); }
export function acceptTrip(tripId, vehicle_id) { return post(`/trips/${tripId}/accept`, { vehicle_id }); }
export function cancelTrip(tripId, reason) { return post(`/trips/${tripId}/cancel`, { reason }); }
export function updateTripStatus(tripId, status) { return patch(`/trips/${tripId}/status`, { status }); }
export function updateDriverLocation(tripId, latitude, longitude) { return patch(`/trips/${tripId}/location`, { latitude, longitude }); }
export function rateTrip(tripId, score, comment) { return post(`/trips/${tripId}/rating`, { score, comment }); }

// Live updates over Server-Sent Events. fetch() is used instead of EventSource
// so the token travels in the Authorization header, not in the URL.
// Reconnects with backoff; onConnect runs on every (re)connection so the app
// can refetch anything it missed while offline.
export function subscribeToEvents({ onEvent, onConnect, onDisconnect }) {
  let stopped = false;
  let controller = null;
  let retryDelay = 1000;
  let retryTimer = null;

  async function connect() {
    if (stopped) return;
    controller = new AbortController();
    try {
      const response = await fetch(`${API_URL}/events`, { headers: { Authorization: `Bearer ${getToken()}`, Accept: 'text/event-stream' }, signal: controller.signal });
      if (response.status === 401 || response.status === 403) { stopped = true; onDisconnect?.('unauthorized'); return; }
      if (!response.ok || !response.body) throw new Error(`Event stream failed (${response.status})`);
      retryDelay = 1000;
      onConnect?.();
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) !== -1) {
          const raw = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          let event = 'message';
          let data = '';
          for (const line of raw.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) data += line.slice(5).trim();
          }
          if (!data) continue;
          try { onEvent(event, JSON.parse(data)); } catch (error) { console.warn('Ignored malformed live update', error); }
        }
      }
    } catch (error) {
      if (stopped || error.name === 'AbortError') return;
    }
    if (stopped) return;
    onDisconnect?.('retrying');
    retryTimer = window.setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 15000);
  }

  connect();
  return () => {
    stopped = true;
    window.clearTimeout(retryTimer);
    controller?.abort();
  };
}
