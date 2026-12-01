import webpush from 'web-push';
import supabase from '../config/supabase.js';
import { appUrl, emailAvailable, emailLayout, sendEmail } from './emailService.js';
import { withinServiceArea } from './driverService.js';

// Notifications that reach people when WeHaul is not open:
// - web push (phone/computer notifications) when VAPID keys are set
// - email to the customer for the moments that matter (driver assigned,
//   receipt, no driver found)
// Everything here is best-effort: a failed notification never fails a trip.

let vapidReady = false;
export function pushConfigured(env = process.env) {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}
function ensureVapid() {
  if (vapidReady || !pushConfigured()) return vapidReady;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:danielubereats3@gmail.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  vapidReady = true;
  return true;
}

export function validSubscription(subscription) {
  return Boolean(subscription && typeof subscription.endpoint === 'string' && /^https:\/\//.test(subscription.endpoint) && subscription.endpoint.length < 1000
    && typeof subscription.keys?.p256dh === 'string' && typeof subscription.keys?.auth === 'string'
    && subscription.keys.p256dh.length < 200 && subscription.keys.auth.length < 100);
}

export async function saveSubscription(userId, subscription, userAgent = '') {
  if (!validSubscription(subscription)) throw Object.assign(new Error('That notification subscription is not valid.'), { statusCode: 400, expose: true });
  const { error } = await supabase.from('push_subscriptions').upsert({
    user_id: userId, endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, user_agent: String(userAgent).slice(0, 200),
  }, { onConflict: 'endpoint' });
  if (error) throw error;
}

export async function removeSubscription(userId, endpoint) {
  await supabase.from('push_subscriptions').delete().eq('user_id', userId).eq('endpoint', String(endpoint || ''));
}

export async function sendPush(userIds, payload) {
  if (!ensureVapid() || !userIds.length) return 0;
  const { data: subs, error } = await supabase.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', userIds);
  if (error) { console.warn(`Push lookup failed: ${error.message}`); return 0; }
  let sent = 0;
  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 600, urgency: 'high' });
      sent += 1;
    } catch (err) {
      // 404/410: the browser dropped this subscription; forget it.
      if (err.statusCode === 404 || err.statusCode === 410) await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      else console.warn(`Push failed (${err.statusCode || err.message})`);
    }
  }));
  return sent;
}

const shortPlace = (address = '') => address.split(',').slice(0, 2).join(',').trim();
const money = (value) => `$${Number(value || 0).toFixed(2)}`;

// What each trip change means for the customer (push + optional email).
export function customerMessage(trip, reason) {
  const route = `${shortPlace(trip.pickup_address)} → ${shortPlace(trip.dropoff_address)}`;
  switch (reason) {
    case 'accepted': return { title: 'Your driver is assigned', body: `A driver accepted your haul: ${route}.`, email: 'assigned' };
    case 'en_route': return { title: 'Your driver is on the way', body: 'Your driver is heading to the pickup now.' };
    case 'picked_up': return { title: 'Items picked up', body: 'Your items are on their way to the drop-off.' };
    case 'delivered': return { title: 'Delivered', body: `Your haul is complete. Total ${money(trip.total_price)} (simulated).`, email: 'receipt' };
    case 'released_by_driver': return { title: 'Finding you another driver', body: 'Your driver had to release the job. Your request is back on the board.' };
    case 'expired': return { title: 'No driver available', body: 'No driver accepted your request in time. You can request again.', email: 'expired' };
    case 'cancelled_by_support': return { title: 'Trip cancelled', body: 'WeHaul support cancelled this trip. No fee was charged.' };
    default: return null;
  }
}

export function driverMessage(trip, reason) {
  if (reason === 'cancelled_by_customer') return { title: 'Trip cancelled', body: `The customer cancelled ${shortPlace(trip.pickup_address)}.` };
  if (reason === 'cancelled_by_support') return { title: 'Trip cancelled', body: 'WeHaul support cancelled this job.' };
  return null;
}

async function customerEmail(trip, kind) {
  if (!emailAvailable()) return;
  const { data: customer } = await supabase.from('users').select('full_name, email, is_active').eq('id', trip.customer_id).maybeSingle();
  if (!customer?.is_active || customer.email.endsWith('@deleted.wehaul')) return;
  const first = customer.full_name.split(' ')[0];
  const link = appUrl();
  const route = `${shortPlace(trip.pickup_address)} to ${shortPlace(trip.dropoff_address)}`;
  const templates = {
    assigned: { subject: 'Your WeHaul driver is assigned', title: 'Your driver is assigned', intro: `Hi ${first}, a driver accepted your haul from ${route}. Open WeHaul to follow them live and contact them.`, button: 'Track my haul', outro: 'You can cancel for free until your driver starts driving to you.' },
    receipt: { subject: `Your WeHaul receipt · ${money(trip.total_price)}`, title: `Receipt · ${money(trip.total_price)}`, intro: `Hi ${first}, your haul from ${route} was delivered. Charged ${money(trip.total_price)} (simulated payment — no real money moved). Reference ${trip.payment_reference || '—'}.`, button: 'Rate your driver', outro: 'Thanks for using WeHaul.' },
    expired: { subject: 'No WeHaul driver was available', title: 'No driver was available', intro: `Hi ${first}, no driver accepted your haul from ${route} in time, so we closed the request. Nothing was charged.`, button: 'Request again', outro: 'Requests often get picked up faster during the day.' },
  };
  const template = templates[kind];
  const { html, text } = emailLayout({ title: template.title, intro: template.intro, buttonLabel: template.button, link, outro: template.outro });
  await sendEmail({ to: customer.email, subject: template.subject, html, text });
}

// Called after every trip change (same moments as the live updates).
export function notifyTripChange(trip, { reason = null, previousDriverId = null } = {}) {
  const run = async () => {
    const forCustomer = customerMessage(trip, reason || trip.status);
    if (forCustomer) {
      await sendPush([trip.customer_id], { title: forCustomer.title, body: forCustomer.body, url: '/', tag: `trip-${trip.id}` });
      if (forCustomer.email) await customerEmail(trip, forCustomer.email);
    }
    const forDriver = driverMessage(trip, reason);
    const driverId = trip.driver_id || previousDriverId;
    if (forDriver && driverId) await sendPush([driverId], { title: forDriver.title, body: forDriver.body, url: '/', tag: `trip-${trip.id}` });
    // New open job: online drivers whose area covers the pickup.
    if (trip.status === 'requested' && !trip.driver_id && pushConfigured()) {
      const { data: drivers } = await supabase.from('driver_profiles').select('user_id, home_lat, home_lng, service_radius_miles').eq('is_online', true);
      const nearby = (drivers || []).filter((profile) => profile.user_id !== previousDriverId && withinServiceArea(trip, profile)).map((profile) => profile.user_id);
      await sendPush(nearby, { title: 'New job near you', body: `${shortPlace(trip.pickup_address)} → ${shortPlace(trip.dropoff_address)} · you earn ${money(Number(trip.estimated_price) * 0.8)}`, url: '/', tag: 'jobs' });
    }
  };
  run().catch((error) => console.warn(`Notification failed: ${error.message}`));
}

export function notifyRating(driverId, score) {
  sendPush([driverId], { title: `You received ${score} ${score === 1 ? 'star' : 'stars'}`, body: 'Thanks for a smooth delivery.', url: '/', tag: 'rating' }).catch(() => {});
}
