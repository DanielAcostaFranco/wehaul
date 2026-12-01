import test from 'node:test';
import assert from 'node:assert/strict';
import { customerMessage, driverMessage, pushConfigured, validSubscription } from '../src/services/notifications.js';

const trip = { id: 't1', pickup_address: '35 N Center St, Rexburg, ID', dropoff_address: 'BYU-Idaho, Rexburg, ID', total_price: 41.5 };

test('customers hear about the moments that matter; some also get an email', () => {
  assert.equal(customerMessage(trip, 'accepted').email, 'assigned');
  assert.equal(customerMessage(trip, 'delivered').email, 'receipt');
  assert.match(customerMessage(trip, 'delivered').body, /\$41\.50/);
  assert.equal(customerMessage(trip, 'expired').email, 'expired');
  assert.equal(customerMessage(trip, 'en_route').email, undefined);
  assert.equal(customerMessage(trip, 'requested'), null);
  assert.equal(customerMessage(trip, 'cancelled_by_customer'), null); // they did it themselves
});

test('drivers hear when a job is cancelled under them', () => {
  assert.match(driverMessage(trip, 'cancelled_by_customer').body, /35 N Center St/);
  assert.equal(driverMessage(trip, 'accepted'), null);
});

test('push subscriptions are validated before saving', () => {
  const good = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'BPk', auth: 'xyz' } };
  assert.equal(validSubscription(good), true);
  assert.equal(validSubscription({ ...good, endpoint: 'http://insecure.example' }), false);
  assert.equal(validSubscription({ endpoint: good.endpoint }), false);
  assert.equal(validSubscription(null), false);
  assert.equal(pushConfigured({}), false);
  assert.equal(pushConfigured({ VAPID_PUBLIC_KEY: 'a', VAPID_PRIVATE_KEY: 'b' }), true);
});
