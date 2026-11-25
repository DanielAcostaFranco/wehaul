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
