import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-only-wehaul-secret';

test('bcrypt hashes a password without storing the original password', async () => {
  const password = 'CorrectHorseBatteryStaple!';
  const hash = await bcrypt.hash(password, 10);

  assert.notEqual(hash, password);
  assert.equal(await bcrypt.compare(password, hash), true);
  assert.equal(await bcrypt.compare('wrong-password', hash), false);
});

test('JWT contains the user identity and role and rejects tampering', () => {
  const token = jwt.sign({ sub: 'user-123', role: 'customer', email: 'customer@example.com' }, process.env.JWT_SECRET, { expiresIn: '7d' });
  const payload = jwt.verify(token, process.env.JWT_SECRET);

  assert.equal(payload.sub, 'user-123');
  assert.equal(payload.role, 'customer');
  assert.throws(() => jwt.verify(`${token}tampered`, process.env.JWT_SECRET));
});

import { GoogleAuthError, profileFromPayload, resolveGoogleAccount, verifyGoogleCredential } from '../src/services/googleAuth.js';

test('Google profile requires a verified email and normalizes it', () => {
  const profile = profileFromPayload({ sub: '123', email: ' Ana@Example.com ', email_verified: true, name: 'Ana Ruiz' });
  assert.deepEqual(profile, { sub: '123', email: 'ana@example.com', full_name: 'Ana Ruiz' });
  assert.throws(() => profileFromPayload({ sub: '123', email: 'a@b.com', email_verified: false }), GoogleAuthError);
  assert.throws(() => profileFromPayload({ sub: '123' }), GoogleAuthError);
  assert.equal(profileFromPayload({ sub: '1', email: 'x@y.com', email_verified: 'true' }).full_name, 'x');
});

test('Google account resolution: login, link, create, and refusals', () => {
  const linked = { id: 'u1', google_sub: 'g1', is_active: true };
  const passwordUser = { id: 'u2', google_sub: null, is_active: true };
  assert.equal(resolveGoogleAccount({ byGoogle: linked, byEmail: linked }).action, 'login');
  assert.equal(resolveGoogleAccount({ byGoogle: null, byEmail: passwordUser }).action, 'link');
  assert.equal(resolveGoogleAccount({ byGoogle: null, byEmail: { ...passwordUser, google_sub: 'other' } }).action, 'conflict');
  assert.equal(resolveGoogleAccount({ byGoogle: { ...linked, is_active: false } }).action, 'blocked');
  assert.equal(resolveGoogleAccount({ byGoogle: null, byEmail: null }).action, 'needs_role');
  assert.equal(resolveGoogleAccount({ byGoogle: null, byEmail: null, role: 'admin' }).action, 'bad_role');
  assert.equal(resolveGoogleAccount({ byGoogle: null, byEmail: null, role: 'driver' }).action, 'create');
});

test('Google sign-in is refused when the server has no client ID or the token is junk', async () => {
  const saved = process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_ID;
  await assert.rejects(verifyGoogleCredential('x'.repeat(50)), (error) => error.status === 503);
  process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
  await assert.rejects(verifyGoogleCredential('short'), (error) => error.status === 400);
  await assert.rejects(verifyGoogleCredential('a.b.c'.repeat(10)), (error) => error.status === 401);
  if (saved) process.env.GOOGLE_CLIENT_ID = saved; else delete process.env.GOOGLE_CLIENT_ID;
});

import { validateSignup } from '../src/controllers/authController.js';

test('sign-up rejects bad names, emails and passwords before touching the database', () => {
  const ok = { full_name: 'Ana Ruiz', email: 'ana@example.com', password: 'longenough1' };
  assert.equal(validateSignup(ok), null);
  assert.match(validateSignup({ ...ok, full_name: 'x'.repeat(121) }), /120/);
  for (const email of ['not-an-email', 'a@b', 'a b@c.com', '@c.com', `${'a'.repeat(250)}@x.com`]) assert.match(validateSignup({ ...ok, email }), /valid email/, email);
  assert.match(validateSignup({ ...ok, password: 'short' }), /at least 8/);
  assert.match(validateSignup({ ...ok, password: 'p'.repeat(73) }), /72/);
  assert.match(validateSignup({ ...ok, password: 'ñ'.repeat(40) }), /72/); // 80 bytes in UTF-8
});

import { assertSafeDatabase, isLocalDatabase } from '../src/config/supabase.js';

test('a development machine cannot use the production database by accident', () => {
  assert.equal(isLocalDatabase('http://127.0.0.1:54321'), true);
  assert.equal(isLocalDatabase('http://localhost:54321/'), true);
  assert.equal(isLocalDatabase('https://abc.supabase.co'), false);
  assert.equal(isLocalDatabase('http://localhost.evil.com'), false);
  assert.doesNotThrow(() => assertSafeDatabase('http://127.0.0.1:54321', {}));
  assert.throws(() => assertSafeDatabase('https://abc.supabase.co', {}), /remote/);
  assert.doesNotThrow(() => assertSafeDatabase('https://abc.supabase.co', { RENDER: 'true' }));
  assert.doesNotThrow(() => assertSafeDatabase('https://abc.supabase.co', { ALLOW_REMOTE_DB: 'true' }));
});

import { searchPattern } from '../src/services/adminService.js';

test('admin search text cannot inject filters or wildcards', () => {
  assert.equal(searchPattern('  ana '), '%ana%');
  assert.equal(searchPattern('50%_off'), '%50\\%\\_off%');
  assert.equal(searchPattern('x,role.eq.driver)'), '%x role.eq.driver %');
  assert.equal(searchPattern(''), null);
});
