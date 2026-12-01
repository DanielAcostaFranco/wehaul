import { notifyTripChange } from './notifications.js';

// In-process real-time hub using Server-Sent Events.
// Every connected browser keeps one open stream; the API pushes trip changes
// to the customer, the assigned driver, and (for open jobs) every driver.
// This works for a single API instance. Several instances would need a shared
// channel such as Supabase Realtime or Redis pub/sub.

const connections = new Map(); // userId -> Set<{ role, response }>
const HEARTBEAT_MS = 25000;

export function connectionCount() {
  let count = 0;
  for (const set of connections.values()) count += set.size;
  return count;
}

export function subscribe(user, request, response) {
  response.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  response.flushHeaders?.();
  response.write('retry: 3000\n\n');
  writeEvent(response, 'ready', { at: new Date().toISOString() });

  const entry = { role: user.role, response };
  if (!connections.has(user.sub)) connections.set(user.sub, new Set());
  connections.get(user.sub).add(entry);

  const heartbeat = setInterval(() => response.write(': ping\n\n'), HEARTBEAT_MS);
  request.on('close', () => {
    clearInterval(heartbeat);
    const set = connections.get(user.sub);
    set?.delete(entry);
    if (set && set.size === 0) connections.delete(user.sub);
  });
}

function writeEvent(response, event, data) {
  response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function publishToUser(userId, event, data) {
  if (!userId) return;
  for (const { response } of connections.get(userId) || []) writeEvent(response, event, data);
}

export function publishToRole(role, event, data, { except } = {}) {
  for (const [userId, set] of connections) {
    if (userId === except) continue;
    for (const entry of set) if (entry.role === role) writeEvent(entry.response, event, data);
  }
}

// Decide who must hear about a trip change. Kept pure so it can be unit tested.
export function tripAudience(trip, previousDriverId = null) {
  const users = new Set([trip.customer_id]);
  if (trip.driver_id) users.add(trip.driver_id);
  if (previousDriverId) users.add(previousDriverId);
  const isOpenJob = trip.status === 'requested' && !trip.driver_id;
  return { users: [...users].filter(Boolean), openJob: isOpenJob, closedJob: !isOpenJob };
}

// Strip location details of other drivers' jobs and private fields before broadcasting to the job board.
export function jobBoardView(trip) {
  const { driver_lat: _lat, driver_lng: _lng, driver_location_updated_at: _at, cancelled_by: _by, ...rest } = trip;
  return rest;
}

export function publishTripChange(trip, { previousDriverId = null, reason = null } = {}) {
  const audience = tripAudience(trip, previousDriverId);
  for (const userId of audience.users) publishToUser(userId, 'trip.updated', { trip, reason });
  if (audience.openJob) publishToRole('driver', 'job.available', { trip: jobBoardView(trip) });
  else publishToRole('driver', 'job.removed', { trip_id: trip.id });
  // Same moment, for people who don't have WeHaul open: push and email.
  if (process.env.NODE_ENV !== 'test') notifyTripChange(trip, { reason, previousDriverId });
}

export function publishDriverLocation(trip) {
  publishToUser(trip.customer_id, 'trip.location', {
    trip_id: trip.id,
    driver_lat: trip.driver_lat,
    driver_lng: trip.driver_lng,
    driver_location_updated_at: trip.driver_location_updated_at,
  });
}
