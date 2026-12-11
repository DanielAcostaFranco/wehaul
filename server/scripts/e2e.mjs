// End-to-end check of WeHaul against a running LOCAL API (npm run dev in server/,
// local Supabase from npm run db:start). Creates throwaway e2e-* accounts.
//   node scripts/e2e.mjs            (from server/)
// Wipe the test data afterwards with `npm run db:reset` in the project root.
import { randomBytes } from 'node:crypto';

const API = process.env.E2E_API || 'http://127.0.0.1:5001/api';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(API)) {
  console.error('E2E tests only run against a local API. Refusing to use', API);
  process.exit(1);
}

const run = Date.now().toString(36);
const password = randomBytes(12).toString('base64url');
let passed = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) passed += 1; else failures.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function call(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}

// Live updates (Server-Sent Events) for one account.
function listen(token) {
  const events = [];
  const controller = new AbortController();
  (async () => {
    try {
      const response = await fetch(`${API}/events`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let index;
        while ((index = buffer.indexOf('\n\n')) !== -1) {
          const raw = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          const event = raw.match(/^event: (.*)$/m)?.[1];
          const data = raw.match(/^data: (.*)$/m)?.[1];
          if (event && data) events.push({ event, data: JSON.parse(data) });
        }
      }
    } catch { /* stopped */ }
  })();
  return {
    stop: () => controller.abort(),
    async waitFor(predicate, ms = 5000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const found = events.find(predicate);
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return null;
    },
  };
}

async function register(role, n) {
  const email = `e2e-${role}${n}-${run}@wehaul.test`;
  const result = await call('/auth/register', { method: 'POST', body: { full_name: `E2E ${role} ${n}`, email, password, role } });
  if (result.status !== 201) throw new Error(`register ${role}: ${JSON.stringify(result.body)}`);
  return { token: result.body.token, id: result.body.user.id };
}

async function verifyPhone(account, phone) {
  const sent = await call('/auth/phone/start', { token: account.token, method: 'POST', body: { phone } });
  return call('/auth/phone/check', { token: account.token, method: 'POST', body: { phone, code: sent.body.data?.demo_code } });
}

const onboarding = (phone, plate) => ({
  phone, home_city: 'Rexburg, Idaho', home_lat: 43.826, home_lng: -111.789, service_radius_miles: 25,
  vehicle: { type: 'standard_pickup', make: 'Ford', model: 'F-150', year: 2019, color: 'White', license_plate: plate, plate_state: 'ID' },
  license: { number: 'E2E12345678', state: 'ID', expires_on: '2030-01-01' }, agree_terms: true, background_check_consent: true,
});

const health = await call('/health');
if (health.status !== 200) { console.error('The local API is not running on', API); process.exit(1); }
const config = await call('/auth/config');
if (config.body.sms_provider === 'twilio') { console.error('E2E needs codes shown on screen (no TWILIO_* in server/.env).'); process.exit(1); }

// --- Accounts and sign-up validation
const customer = await register('customer', 1);
const customer2 = await register('customer', 2);
const driver = await register('driver', 1);
const driver2 = await register('driver', 2);
let r = await call('/auth/register', { method: 'POST', body: { full_name: 'x', email: 'not-an-email', password } });
check('invalid email rejected', r.status === 400);
r = await call('/auth/register', { method: 'POST', body: { full_name: 'x', email: `e2e-dup-${run}@wehaul.test`, password, role: 'admin' } });
check('unknown role rejected', r.status === 400);
r = await call('/trips', { token: 'not.a.token' });
check('bad token rejected', r.status === 401);

const customerStream = listen(customer.token);
const driverStream = listen(driver.token);
const driver2Stream = listen(driver2.token);
await new Promise((resolve) => setTimeout(resolve, 400));

// --- Driver onboarding gates
r = await call('/trips/available', { token: driver.token });
check('job board locked before onboarding', r.status === 403 && r.body.code === 'ONBOARDING_REQUIRED');
r = await call('/driver/onboarding', { token: driver.token, method: 'POST', body: onboarding('2085550100', `E2E-${run}`.slice(0, 12)) });
check('onboarding needs a verified phone', r.status === 400 && r.body.code === 'PHONE_NOT_VERIFIED');
r = await call('/auth/phone/start', { token: driver.token, method: 'POST', body: { phone: '2085550100' } });
const code = r.body.data?.demo_code;
check('verification code sent (demo SMS)', r.status === 200 && /^\d{6}$/.test(code || ''));
r = await call('/auth/phone/start', { token: driver.token, method: 'POST', body: { phone: '2085550100' } });
check('resend has to wait', r.status === 429 && r.body.code === 'RESEND_LIMIT');
r = await call('/auth/phone/check', { token: driver.token, method: 'POST', body: { phone: '2085550100', code: code === '000000' ? '111111' : '000000' } });
check('wrong code rejected', r.status === 400 && r.body.code === 'WRONG_CODE');
r = await call('/auth/phone/check', { token: driver2.token, method: 'POST', body: { phone: '2085550100', code } });
check('code cannot be used by another account', r.status === 400);
r = await call('/auth/phone/check', { token: driver.token, method: 'POST', body: { phone: '2085550100', code } });
check('right code verifies the phone', r.status === 200 && r.body.data.phone === '2085550100');
r = await call('/driver/onboarding', { token: driver.token, method: 'POST', body: { ...onboarding('2085550100', 'X1'), license: { number: '1', state: 'ZZ', expires_on: '2020-01-01' } } });
check('bad onboarding answers rejected per field', r.status === 400 && r.body.data?.errors?.license_expires_on);
r = await call('/driver/onboarding', { token: driver.token, method: 'POST', body: onboarding('2085550100', `E2E-${run}`.slice(0, 12)) });
check('driver completes onboarding', r.status === 201 && r.body.data.profile.onboarding_complete && r.body.data.profile.license_last4 === '5678');
const vehicle = r.body.data.vehicle;
await verifyPhone(driver2, '2085550101');
r = await call('/driver/onboarding', { token: driver2.token, method: 'POST', body: onboarding('2085550101', `E2F-${run}`.slice(0, 12)) });
check('second driver completes onboarding', r.status === 201);
const vehicle2 = r.body.data.vehicle;
const edited = { type: 'van_trailer', make_model: '2021 Ram ProMaster', color: 'Gray', license_plate: 'van 77', plate_state: 'UT' };
r = await call('/trips/vehicles', { token: driver.token, method: 'POST', body: { type: 'standard_pickup', make_model: '2015 Ford F-150' } });
const spare = r.body.data;
check('driver adds another vehicle', r.status === 201 && spare.is_active);
r = await call(`/trips/vehicles/${spare.id}`, { token: driver2.token, method: 'PATCH', body: edited });
check("drivers cannot edit someone else's vehicle", r.status === 404);
r = await call(`/trips/vehicles/${spare.id}`, { token: driver2.token, method: 'DELETE' });
check("drivers cannot delete someone else's vehicle", r.status === 404);
r = await call(`/trips/vehicles/${spare.id}`, { token: driver.token, method: 'PATCH', body: edited });
check('driver edits a vehicle', r.status === 200 && r.body.data.type === 'van_trailer' && r.body.data.year === 2021 && r.body.data.license_plate === 'VAN 77' && r.body.data.is_active);
r = await call(`/trips/vehicles/${spare.id}`, { token: driver.token, method: 'PATCH', body: { ...edited, license_plate: '' } });
check('a saved plate cannot be removed', r.status === 400);
r = await call(`/trips/vehicles/${spare.id}`, { token: driver.token, method: 'DELETE' });
check('driver deletes a vehicle', r.status === 204);
r = await call('/trips/vehicles', { token: driver.token });
check('deleted vehicle is gone from the fleet', r.status === 200 && !r.body.data.some((item) => item.id === spare.id));
r = await call('/trips/available', { token: driver.token });
check('offline drivers see no jobs', r.status === 200 && r.body.data.length === 0 && r.body.meta?.online === false);
r = await call('/trips/00000000-0000-4000-8000-000000000000/accept', { token: driver.token, method: 'POST', body: { vehicle_id: vehicle.id } });
check('offline drivers cannot accept', r.status === 409 && r.body.code === 'DRIVER_OFFLINE');
for (const account of [driver, driver2]) {
  r = await call('/driver/status', { token: account.token, method: 'PATCH', body: { online: true } });
  check('driver goes online', r.status === 200 && r.body.data.is_online === true);
}

// --- Quotes
const pickup = { lat: 43.8231, lng: -111.7924 };
const dropoff = { lat: 43.859, lng: -111.777 };
const route = { pickup_lat: pickup.lat, pickup_lng: pickup.lng, dropoff_lat: dropoff.lat, dropoff_lng: dropoff.lng };
const extras = { pickup_stairs: 2, pickup_elevator: false, dropoff_stairs: 3, dropoff_elevator: true, needs_help: true };
r = await call('/trips/quote', { token: customer.token, method: 'POST', body: route });
check('quote returns all vehicle prices', r.status === 200 && r.body.data.options.length === 3);
const basePickupPrice = r.body.data.options.find((option) => option.vehicle_type === 'standard_pickup').price;
r = await call('/trips/quote', { token: customer.token, method: 'POST', body: { ...route, ...extras } });
const pickupPrice = r.body.data.options.find((option) => option.vehicle_type === 'standard_pickup').price;
check('stairs without elevator and help are added to the price', Math.abs(pickupPrice - basePickupPrice - 30) < 0.01, `${basePickupPrice} -> ${pickupPrice}`);
r = await call('/trips/quote', { token: customer.token, method: 'POST', body: { ...route, pickup_stairs: 40 } });
check('impossible stairs rejected', r.status === 400);

// --- Item photos
async function upload(token, bytes, type = 'image/jpeg') {
  const response = await fetch(`${API}/trips/photos`, { method: 'POST', headers: { 'Content-Type': type, Authorization: `Bearer ${token}` }, body: bytes });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}
const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(2000)]);
r = await upload(customer.token, fakeJpeg);
check('customer uploads an item photo', r.status === 201 && r.body.data.path?.startsWith(customer.id) && r.body.data.url);
const photoPath = r.body.data.path;
r = await upload(customer.token, Buffer.from('<svg onload=alert(1)></svg>'), 'image/png');
check('non-images rejected even with an image content type', r.status === 400 && r.body.code === 'PHOTO_TYPE');
r = await upload(driver.token, fakeJpeg);
check('drivers cannot upload trip photos', r.status === 403);
const otherPhoto = (await upload(customer2.token, fakeJpeg)).body.data.path;
r = await call('/trips/quote', { token: customer.token, method: 'POST', body: { pickup_lat: 51.5, pickup_lng: -0.12, dropoff_lat: 51.52, dropoff_lng: -0.1 } });
check('quotes outside the US rejected', r.status === 400 && r.body.code === 'OUTSIDE_SERVICE_AREA');
r = await call('/trips/quote', { token: driver.token, method: 'POST', body: route });
check('drivers cannot request quotes', r.status === 403);

// --- Request, accept, race
const request = { pickup_address: '35 N Center St, Rexburg, ID', dropoff_address: 'BYU-Idaho, Rexburg, ID', vehicle_type: 'standard_pickup', ...route, payment_method: 'demo_card', items_description: 'A three-seat sofa and two boxes', driver_notes: 'Gate code 1234', photo_paths: [photoPath], ...extras };
r = await call('/trips', { token: customer2.token, method: 'POST', body: { ...request, photo_paths: [], quoted_price: pickupPrice } });
check('customers can request without a phone number', r.status === 201);
r = await call(`/trips/${r.body.data?.id}/cancel`, { token: customer2.token, method: 'POST', body: {} });
check('that request can be cancelled', r.status === 200);
await verifyPhone(customer, '2085550142');
r = await call('/trips', { token: customer.token, method: 'POST', body: { ...request, items_description: '' } });
check('a trip needs a description of the items', r.status === 400);
r = await call('/trips', { token: customer.token, method: 'POST', body: { ...request, photo_paths: [otherPhoto] } });
check("someone else's photo cannot be attached", r.status === 400 && r.body.code === 'INVALID_PHOTO');
r = await call('/trips', { token: customer.token, method: 'POST', body: { ...request, quoted_price: pickupPrice + 20 } });
check('stale price is refused', r.status === 409 && r.body.code === 'PRICE_CHANGED');
r = await call('/trips', { token: customer.token, method: 'POST', body: { ...request, quoted_price: pickupPrice } });
check('customer requests a trip', r.status === 201 && r.body.data.status === 'requested' && Number(r.body.data.estimated_price) === pickupPrice);
const trip = r.body.data;
check('trip keeps items, stairs, help and photo', trip.items_description === request.items_description && trip.pickup_stairs === 2 && trip.dropoff_elevator === true && trip.needs_help === true && trip.photo_paths?.length === 1 && Number(trip.extras_price) === 30);
r = await call(`/trips/${trip.id}`, { token: driver.token });
check('drivers see the item photos of an open job', r.status === 200 && r.body.data.photos?.length === 1 && r.body.data.photos[0].url);
check('drivers hear about the new job live', Boolean(await driverStream.waitFor((e) => e.event === 'job.available' && e.data.trip.id === trip.id)));
r = await call('/trips', { token: customer.token, method: 'POST', body: { ...request, quoted_price: pickupPrice } });
check('one active trip per customer', r.status === 409);
const [a, b] = await Promise.all([
  call(`/trips/${trip.id}/accept`, { token: driver.token, method: 'POST', body: { vehicle_id: vehicle.id } }),
  call(`/trips/${trip.id}/accept`, { token: driver2.token, method: 'POST', body: { vehicle_id: vehicle2.id } }),
]);
check('only one driver wins the race', [a.status, b.status].sort().join() === '200,409');
const winner = a.status === 200 ? driver : driver2;
const loser = a.status === 200 ? driver2 : driver;
const winnerStream = a.status === 200 ? driverStream : driver2Stream;
check('customer hears the driver was assigned', Boolean(await customerStream.waitFor((e) => e.event === 'trip.updated' && e.data.trip.status === 'accepted')));

// --- Release and re-accept
r = await call(`/trips/${trip.id}/cancel`, { token: winner.token, method: 'POST', body: { reason: 'Truck trouble' } });
check('driver releases the job back to the board', r.status === 200 && r.body.data.status === 'requested' && !r.body.data.driver_id);
r = await call(`/trips/${trip.id}/accept`, { token: winner.token, method: 'POST', body: { vehicle_id: (winner === driver ? vehicle : vehicle2).id } });
check('a driver can accept the released job', r.status === 200);

// --- Trip progress, live location, contact details
r = await call(`/trips/${trip.id}/status`, { token: loser.token, method: 'PATCH', body: { status: 'en_route' } });
check('other drivers cannot update the trip', r.status === 409);
r = await call(`/trips/${trip.id}/status`, { token: winner.token, method: 'PATCH', body: { status: 'delivered' } });
check('statuses cannot be skipped', r.status === 409);
r = await call(`/trips/${trip.id}/status`, { token: winner.token, method: 'PATCH', body: { status: 'en_route' } });
check('driver heads to pickup', r.status === 200 && r.body.data.status === 'en_route');
r = await call(`/trips/${trip.id}/location`, { token: winner.token, method: 'PATCH', body: { latitude: 43.83, longitude: -111.8 } });
check('driver shares location', r.status === 200);
check('customer gets the location live', Boolean(await customerStream.waitFor((e) => e.event === 'trip.location' && e.data.trip_id === trip.id)));
r = await call(`/trips/${trip.id}`, { token: customer.token });
check('customer sees plate and driver phone during the trip', r.body.data.vehicle?.license_plate && r.body.data.driver?.phone);
r = await call(`/trips/${trip.id}`, { token: winner.token });
check('driver sees the customer phone during the trip', r.body.data.customer?.phone === '2085550142');
r = await call(`/trips/${trip.id}`, { token: customer2.token });
check('other customers cannot see the trip', r.status === 404);
r = await call(`/trips/${trip.id}/status`, { token: winner.token, method: 'PATCH', body: { status: 'picked_up' } });
check('items picked up', r.status === 200);
const usedVehicle = (winner === driver ? vehicle : vehicle2).id;
r = await call(`/trips/vehicles/${usedVehicle}`, { token: winner.token, method: 'DELETE' });
check('a vehicle on an active job cannot be deleted', r.status === 409 && r.body.code === 'VEHICLE_IN_USE');
r = await call(`/trips/vehicles/${usedVehicle}`, { token: winner.token, method: 'PATCH', body: edited });
check('a vehicle on an active job cannot be edited', r.status === 409 && r.body.code === 'VEHICLE_IN_USE');
r = await call(`/trips/${trip.id}/cancel`, { token: customer.token, method: 'POST', body: {} });
check('customer cannot cancel after pickup', r.status === 409);
r = await call(`/trips/${trip.id}/status`, { token: winner.token, method: 'PATCH', body: { status: 'delivered' } });
check('delivered and simulated charge captured', r.status === 200 && r.body.data.payment_status === 'paid' && r.body.data.payment_reference?.startsWith('SIM-PAY'));
r = await call(`/trips/${trip.id}/location`, { token: winner.token, method: 'PATCH', body: { latitude: 43.83, longitude: -111.8 } });
check('location sharing stops after delivery', r.status === 409);

// --- Rating
r = await call(`/trips/${trip.id}/rating`, { token: customer.token, method: 'POST', body: { score: 9 } });
check('out-of-range rating rejected', r.status === 400);
r = await call(`/trips/${trip.id}/rating`, { token: customer.token, method: 'POST', body: { score: 5, comment: 'Great' } });
check('customer rates the driver', r.status === 201);
check('driver hears about the rating', Boolean(await winnerStream.waitFor((e) => e.event === 'trip.rated')));
r = await call(`/trips/${trip.id}/rating`, { token: customer.token, method: 'POST', body: { score: 4 } });
check('cannot rate twice', r.status === 409);

// --- Cancellation fee
r = await call('/trips', { token: customer.token, method: 'POST', body: request });
const trip2 = r.body.data;
await call(`/trips/${trip2.id}/accept`, { token: winner.token, method: 'POST', body: { vehicle_id: (winner === driver ? vehicle : vehicle2).id } });
await call(`/trips/${trip2.id}/status`, { token: winner.token, method: 'PATCH', body: { status: 'en_route' } });
r = await call(`/trips/${trip2.id}/cancel`, { token: customer.token, method: 'POST', body: {} });
check('cancelling with the driver on the way charges the fee', r.status === 200 && r.body.data.status === 'cancelled' && Number(r.body.data.total_price) === 10);

// --- Forgot password and email confirmation (demo email locally)
const resetEmail = `e2e-customer1-${run}@wehaul.test`;
r = await call('/auth/password/forgot', { method: 'POST', body: { email: 'nobody-' + run + '@wehaul.test' } });
const unknownMessage = r.body.message;
check('unknown email gets the same answer (no account leak)', r.status === 200 && !r.body.dev_link);
r = await call('/auth/password/forgot', { method: 'POST', body: { email: resetEmail } });
check('reset link sent', r.status === 200 && r.body.message === unknownMessage && r.body.dev_link?.includes('?reset='));
const firstLink = new URL(r.body.dev_link).searchParams.get('reset');
r = await call('/auth/password/forgot', { method: 'POST', body: { email: resetEmail } });
const resetToken = new URL(r.body.dev_link).searchParams.get('reset');
r = await call('/auth/password/reset', { method: 'POST', body: { token: firstLink, password: 'NewPassword123' } });
check('an older reset link stops working when a new one is sent', r.status === 400);
r = await call('/auth/password/reset', { method: 'POST', body: { token: resetToken, password: 'short' } });
check('weak new password rejected', r.status === 400);
r = await call('/auth/password/reset', { method: 'POST', body: { token: resetToken, password: 'NewPassword123' } });
check('password reset signs the user in', r.status === 200 && r.body.token && r.body.user.email === resetEmail && r.body.user.email_verified_at && !r.body.user.password_hash);
r = await call('/auth/password/reset', { method: 'POST', body: { token: resetToken, password: 'Another12345' } });
check('a reset link works only once', r.status === 400 && r.body.code === 'LINK_USED');
r = await call('/auth/login', { method: 'POST', body: { email: resetEmail, password } });
check('old password no longer works', r.status === 401);
r = await call('/auth/login', { method: 'POST', body: { email: resetEmail, password: 'NewPassword123' } });
check('new password works', r.status === 200);
r = await call('/auth/me', { token: customer2.token });
check('new accounts start with an unconfirmed email', r.status === 200 && r.body.user.email_verified_at === null);
r = await call('/auth/email/send', { token: customer2.token, method: 'POST' });
const verifyToken = r.body.data?.dev_link && new URL(r.body.data.dev_link).searchParams.get('verify');
check('confirmation link sent', r.status === 200 && verifyToken);
r = await call('/auth/email/verify', { method: 'POST', body: { token: 'x'.repeat(43) } });
check('made-up confirmation link rejected', r.status === 400);
r = await call('/auth/email/verify', { method: 'POST', body: { token: verifyToken } });
check('email confirmed', r.status === 200 && r.body.data.email_verified_at);
r = await call('/auth/email/send', { token: customer2.token, method: 'POST' });
check('confirmed accounts are not sent more links', r.status === 200 && r.body.data.status === 'already_verified');

// --- Account page
r = await call('/account', { token: customer.token, method: 'PATCH', body: { full_name: '  Ana   Ruiz ' } });
check('name updated and tidied', r.status === 200 && r.body.user.full_name === 'Ana Ruiz' && !r.body.user.password_hash);
r = await call('/account/password', { token: customer.token, method: 'POST', body: { current_password: 'wrong-password', new_password: 'BrandNew12345' } });
check('password change needs the current password', r.status === 403 && r.body.code === 'WRONG_PASSWORD');
r = await call('/account/password', { token: customer.token, method: 'POST', body: { current_password: 'NewPassword123', new_password: 'BrandNew12345' } });
check('password changed', r.status === 200);
r = await call('/auth/login', { method: 'POST', body: { email: resetEmail, password: 'BrandNew12345' } });
check('new password signs in', r.status === 200);
const changedEmail = `e2e-changed-${run}@wehaul.test`;
r = await call('/account/email', { token: customer.token, method: 'POST', body: { new_email: `e2e-customer2-${run}@wehaul.test`, password: 'BrandNew12345' } });
check("can't switch to an email another account uses", r.status === 409 && r.body.code === 'EMAIL_TAKEN');
r = await call('/account/email', { token: customer.token, method: 'POST', body: { new_email: changedEmail, password: 'BrandNew12345' } });
const changeToken = r.body.data?.dev_link && new URL(r.body.data.dev_link).searchParams.get('email-change');
check('email change sends a link to the new address', r.status === 200 && r.body.data.pending_email === changedEmail && changeToken);
r = await call('/auth/login', { method: 'POST', body: { email: resetEmail, password: 'BrandNew12345' } });
check('old email still works until the link is opened', r.status === 200);
r = await call('/account/email/confirm', { method: 'POST', body: { token: changeToken } });
check('email changed after opening the link', r.status === 200 && r.body.user.email === changedEmail && r.body.token);
r = await call('/auth/login', { method: 'POST', body: { email: changedEmail, password: 'BrandNew12345' } });
check('sign in with the new email', r.status === 200);
r = await call('/driver/profile', { token: winner.token, method: 'PATCH', body: { home_city: 'Idaho Falls, Idaho', home_lat: 43.49, home_lng: -112.03, service_radius_miles: 50 } });
check('driver changes work area', r.status === 200 && r.body.data.home_city === 'Idaho Falls, Idaho' && r.body.data.service_radius_miles === 50);
r = await call('/driver/profile', { token: winner.token, method: 'PATCH', body: { license: { number: 'NEW99990000', state: 'UT', expires_on: '2031-05-05' } } });
check('driver updates license', r.status === 200 && r.body.data.license_last4 === '0000' && r.body.data.license_state === 'UT');
r = await call('/account/delete', { token: customer2.token, method: 'POST', body: { password: 'wrong' } });
check('deleting needs the password', r.status === 403);
r = await call('/account/delete', { token: customer2.token, method: 'POST', body: { password } });
check('account deleted', r.status === 200 && r.body.data.deleted);
r = await call('/trips', { token: customer2.token });
check('a deleted account loses access right away', r.status === 401 && r.body.code === 'ACCOUNT_INACTIVE');
r = await call('/auth/login', { method: 'POST', body: { email: `e2e-customer2-${run}@wehaul.test`, password } });
check('a deleted account cannot sign in', r.status === 401);

// --- Push notifications
r = await call('/push/config');
check('push config gives the public key', r.status === 200 && r.body.data.enabled === true && r.body.data.public_key?.length > 40);
r = await call('/push/subscribe', { token: customer.token, method: 'POST', body: { subscription: { endpoint: 'http://not-https.example', keys: { p256dh: 'x', auth: 'y' } } } });
check('bad push subscriptions rejected', r.status === 400);
r = await call('/push/subscribe', { token: customer.token, method: 'POST', body: { subscription: { endpoint: `https://push.example.invalid/${run}`, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } } } });
check('push subscription saved', r.status === 201);
r = await call('/push/unsubscribe', { token: customer.token, method: 'POST', body: { endpoint: `https://push.example.invalid/${run}` } });
check('push subscription removed', r.status === 200);

// --- Admin (the local demo customer is an admin in supabase/seed.sql)
r = await call('/admin/stats', { token: customer.token });
check('admin tools are closed to everyone else', r.status === 403);
const admin = await call('/auth/login', { method: 'POST', body: { email: 'customer@wehaul.demo', password: 'Demo1234!' } });
const adminToken = admin.body.token;
check('admin signs in and is marked admin', admin.status === 200 && admin.body.user.is_admin === true);
r = await call('/admin/stats', { token: adminToken });
check('admin sees platform numbers', r.status === 200 && Number.isInteger(r.body.data.drivers));
r = await call(`/admin/users?q=${encodeURIComponent(`e2e-driver2-${run}`)}`, { token: adminToken });
check('admin finds a person by email', r.status === 200 && r.body.data.length === 1 && r.body.data[0].id === driver2.id);
const target = r.body.data[0];
r = await call(`/admin/users/${target.id}`, { token: adminToken, method: 'PATCH', body: { is_active: false } });
check('admin suspends an account', r.status === 200 && r.body.data.is_active === false);
r = await call('/trips', { token: driver2.token });
check('suspended account is locked out right away', r.status === 401 && r.body.code === 'ACCOUNT_INACTIVE');
r = await call(`/admin/users/${target.id}`, { token: adminToken, method: 'PATCH', body: { is_active: true } });
r = await call('/trips', { token: driver2.token });
check('restored account works again', r.status === 200);
r = await call('/trips', { token: customer.token, method: 'POST', body: request });
const stuck = r.body.data;
r = await call(`/admin/trips/${stuck.id}/cancel`, { token: adminToken, method: 'POST', body: { reason: 'Customer asked support' } });
check('admin cancels a trip with no fee', r.status === 200 && r.body.data.status === 'cancelled' && r.body.data.payment_status === 'pending' && /support/.test(r.body.data.cancellation_reason));
r = await call('/admin/trips?status=cancelled', { token: adminToken });
check('admin lists trips with people', r.status === 200 && r.body.data.some((t) => t.id === stuck.id && t.customer?.id === customer.id));

for (const stream of [customerStream, driverStream, driver2Stream]) stream.stop();
console.log(`\n${passed}/${passed + failures.length} passed${failures.length ? `\nFailed: ${failures.join('; ')}` : ''}`);
process.exit(failures.length ? 1 : 0);
