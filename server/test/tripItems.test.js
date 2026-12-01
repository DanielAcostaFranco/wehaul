import test from 'node:test';
import assert from 'node:assert/strict';
import { extrasPrice, priceFor, quoteOptions, readExtras } from '../src/services/pricing.js';
import { detectImageType, validatePhotoPaths } from '../src/services/photos.js';

test('stairs cost $5 per flight unless there is an elevator; help costs $20', () => {
  assert.equal(extrasPrice({}), 0);
  assert.equal(extrasPrice({ pickup_stairs: 2, dropoff_stairs: 1 }), 15);
  assert.equal(extrasPrice({ pickup_stairs: 3, pickup_elevator: true, dropoff_stairs: 1 }), 5);
  assert.equal(extrasPrice({ needs_help: true }), 20);
  const [suv] = quoteOptions(3, 7, { pickup_stairs: 2, needs_help: true });
  assert.equal(suv.extras_price, 30);
  assert.equal(suv.price, Math.round((priceFor('small_cargo_suv', 3, 7) + 30) * 100) / 100);
});

test('extras from the request are validated', () => {
  assert.deepEqual(readExtras({}), { pickup_stairs: 0, pickup_elevator: false, dropoff_stairs: 0, dropoff_elevator: false, needs_help: false });
  assert.deepEqual(readExtras({ pickup_stairs: '2', needs_help: true, dropoff_elevator: 'yes' }).pickup_stairs, 2);
  assert.equal(readExtras({ dropoff_elevator: 'yes' }).dropoff_elevator, false); // only real booleans count
  assert.throws(() => readExtras({ pickup_stairs: 11 }), /between 0 and 10/);
  assert.throws(() => readExtras({ dropoff_stairs: -1 }), /between 0 and 10/);
  assert.throws(() => readExtras({ pickup_stairs: 1.5 }), /between 0 and 10/);
});

test('photos are recognized by their bytes, not their name', () => {
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])).mime, 'image/jpeg');
  assert.equal(detectImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])).ext, 'png');
  assert.equal(detectImageType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])).ext, 'webp');
  assert.equal(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">')), null);
  assert.equal(detectImageType(Buffer.from('short')), null);
});

test('a trip can only use photos its customer uploaded (max 5)', () => {
  const me = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';
  const photo = (owner, n = 1) => `${owner}/${String(n).padStart(8, '0')}-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`;
  assert.deepEqual(validatePhotoPaths(me, undefined), []);
  assert.deepEqual(validatePhotoPaths(me, [photo(me), photo(me)]), [photo(me)]);
  assert.throws(() => validatePhotoPaths(me, [photo(other)]), /not valid/);
  assert.throws(() => validatePhotoPaths(me, ['../../etc/passwd']), /not valid/);
  assert.throws(() => validatePhotoPaths(me, [1, 2, 3, 4, 5, 6].map((n) => photo(me, n))), /up to 5/);
  assert.throws(() => validatePhotoPaths(me, 'x'), /list/);
});
