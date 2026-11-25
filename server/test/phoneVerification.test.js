import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ATTEMPTS, MAX_SENDS_PER_HOUR, RESEND_SECONDS, checkDemoCode, hashCode, normalizeUsPhone, sendWindow, smsProvider, toE164 } from '../src/services/phoneVerification.js';

test('US phone numbers are normalized and junk is rejected', () => {
  assert.equal(normalizeUsPhone('(208) 555-0100'), '2085550100');
  assert.equal(normalizeUsPhone('+1 208 555 0100'), '2085550100');
  assert.equal(normalizeUsPhone('555-0100'), null);
  assert.equal(normalizeUsPhone('(108) 555-0100'), null); // area codes never start with 1
  assert.equal(normalizeUsPhone(null), null);
  assert.equal(toE164('2085550100'), '+12085550100');
});

test('SMS provider is demo unless all three Twilio settings are present', () => {
  assert.equal(smsProvider({}), 'demo');
  assert.equal(smsProvider({ TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't' }), 'demo');
  assert.equal(smsProvider({ TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', TWILIO_VERIFY_SERVICE_SID: 'VA1' }), 'twilio');
});

test('demo codes: right, wrong, expired, too many tries, and bound to the user', () => {
  const now = Date.parse('2026-11-25T12:00:00Z');
  const row = { code_hash: hashCode('user-1', '123456'), expires_at: new Date(now + 60000).toISOString(), attempts: 0 };
  assert.equal(checkDemoCode(row, 'user-1', '123456', now), 'ok');
  assert.equal(checkDemoCode(row, 'user-1', '654321', now), 'wrong');
  assert.equal(checkDemoCode(row, 'user-2', '123456', now), 'wrong'); // someone else's code
  assert.equal(checkDemoCode(row, 'user-1', '12345', now), 'wrong');
  assert.equal(checkDemoCode({ ...row, expires_at: new Date(now - 1).toISOString() }, 'user-1', '123456', now), 'expired');
  assert.equal(checkDemoCode({ ...row, attempts: MAX_ATTEMPTS }, 'user-1', '123456', now), 'too_many');
  assert.equal(checkDemoCode(null, 'user-1', '123456', now), 'missing');
});

test('resending waits between codes and is capped per hour', () => {
  const now = Date.parse('2026-11-25T12:00:00Z');
  assert.equal(sendWindow(null, now).allowed, true);
  const recent = { last_sent_at: new Date(now - 5000).toISOString(), window_started_at: new Date(now - 5000).toISOString(), sends_in_window: 1 };
  const blocked = sendWindow(recent, now);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryIn, RESEND_SECONDS - 5);
  const later = { ...recent, last_sent_at: new Date(now - (RESEND_SECONDS + 1) * 1000).toISOString() };
  assert.equal(sendWindow(later, now).sendsInWindow, 2);
  const capped = { ...later, sends_in_window: MAX_SENDS_PER_HOUR };
  assert.equal(sendWindow(capped, now).reason, 'hourly');
  const nextHour = { ...capped, window_started_at: new Date(now - 3601 * 1000).toISOString() };
  assert.equal(sendWindow(nextHour, now).sendsInWindow, 1);
});
