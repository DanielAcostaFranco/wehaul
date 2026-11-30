import test from 'node:test';
import assert from 'node:assert/strict';
import { hashToken, newToken, tokenState } from '../src/services/accountEmail.js';
import { appUrl, emailAvailable, emailLayout, emailProvider, isLocalDevelopment, sendEmail } from '../src/services/emailService.js';

const local = { SUPABASE_URL: 'http://127.0.0.1:54321' };
const prod = { SUPABASE_URL: 'https://abc.supabase.co', RENDER: 'true' };

test('one-time links: random, stored hashed, single use, expire', () => {
  const token = newToken();
  assert.ok(token.length >= 40 && token !== newToken());
  assert.equal(hashToken(token).length, 64);
  assert.notEqual(hashToken(token), token);
  const now = Date.parse('2026-11-30T12:00:00Z');
  assert.equal(tokenState(null, now), 'missing');
  assert.equal(tokenState({ used_at: '2026-11-30T11:00:00Z', expires_at: '2026-11-30T13:00:00Z' }, now), 'used');
  assert.equal(tokenState({ used_at: null, expires_at: '2026-11-30T11:59:59Z' }, now), 'expired');
  assert.equal(tokenState({ used_at: null, expires_at: '2026-11-30T13:00:00Z' }, now), 'ok');
});

test('email demo mode only works on a laptop; production needs Brevo', async () => {
  assert.equal(emailProvider({}), 'demo');
  assert.equal(emailProvider({ BREVO_API_KEY: 'k', EMAIL_FROM: 'a@b.co' }), 'brevo');
  assert.equal(isLocalDevelopment(local), true);
  assert.equal(isLocalDevelopment(prod), false);
  assert.equal(emailAvailable(local), true);
  assert.equal(emailAvailable(prod), false);
  assert.equal(emailAvailable({ ...prod, BREVO_API_KEY: 'k', EMAIL_FROM: 'a@b.co' }), true);
  await assert.rejects(sendEmail({ to: 'a@b.co', subject: 's', html: '', text: '' }, { env: prod }), (error) => error.statusCode === 503 && error.expose === true);
});

test('Brevo is called with the sender and recipient, and failures are reported', async () => {
  const env = { ...prod, BREVO_API_KEY: 'key-1', EMAIL_FROM: 'team@example.com' };
  let sent;
  const ok = async (url, options) => { sent = { url, options }; return { ok: true, json: async () => ({}) }; };
  await sendEmail({ to: 'ana@example.com', subject: 'Hi', html: '<b>x</b>', text: 'x' }, { env, fetchImpl: ok });
  const body = JSON.parse(sent.options.body);
  assert.equal(sent.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(sent.options.headers['api-key'], 'key-1');
  assert.deepEqual(body.to, [{ email: 'ana@example.com' }]);
  assert.equal(body.sender.email, 'team@example.com');
  const failing = async () => ({ ok: false, status: 401, json: async () => ({ code: 'unauthorized' }) });
  await assert.rejects(sendEmail({ to: 'a@b.co', subject: 's', html: '', text: '' }, { env, fetchImpl: failing }), (error) => error.code === 'EMAIL_FAILED');
});

test('email links use the app address and names are escaped', () => {
  assert.equal(appUrl({ CORS_ORIGIN: 'https://wehaul-omega.vercel.app/, http://localhost:5173' }), 'https://wehaul-omega.vercel.app');
  assert.equal(appUrl({ APP_URL: 'https://app.example.com/' }), 'https://app.example.com');
  assert.equal(appUrl({}), 'http://localhost:5173');
  const { html, text } = emailLayout({ title: 'T', intro: 'Hi <script>', buttonLabel: 'Go', link: 'https://x.co/?reset=a&b', outro: 'o' });
  assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'));
  assert.ok(text.includes('https://x.co/?reset=a&b'));
});
