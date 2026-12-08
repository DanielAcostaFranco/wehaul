import test from 'node:test';
import assert from 'node:assert/strict';
import { cardLabel, isExpired, readCard } from '../src/services/paymentCards.js';

const nextYear = new Date().getFullYear() + 1;

test('readCard keeps only brand, last 4, expiry and name', () => {
  const card = readCard({ brand: 'Visa', last4: '4242', exp_month: '12', exp_year: String(nextYear), holder_name: '  Ana   Cliente ', number: '4242424242424242', cvc: '123' });
  assert.deepEqual(card, { brand: 'visa', last4: '4242', exp_month: 12, exp_year: nextYear, holder_name: 'Ana Cliente' });
  assert.equal('number' in card || 'cvc' in card, false);
});

test('readCard accepts a two-digit year', () => {
  assert.equal(readCard({ brand: 'amex', last4: '0005', exp_month: 1, exp_year: (nextYear + 1) % 100 }).exp_year, nextYear + 1);
});

test('readCard rejects bad brands, digits, months and expired cards', () => {
  assert.throws(() => readCard({ brand: 'bitcoin', last4: '4242', exp_month: 1, exp_year: nextYear }), /kind of card/);
  assert.throws(() => readCard({ brand: 'visa', last4: '42a2', exp_month: 1, exp_year: nextYear }), /valid card number/);
  assert.throws(() => readCard({ brand: 'visa', last4: '4242', exp_month: 13, exp_year: nextYear }), /expiration/);
  assert.throws(() => readCard({ brand: 'visa', last4: '4242', exp_month: 1, exp_year: 2020 }), (error) => error.code === 'CARD_EXPIRED');
});

test('cardLabel and isExpired', () => {
  assert.equal(cardLabel({ brand: 'mastercard', last4: '4444' }), 'Mastercard •••• 4444');
  const now = new Date(2026, 11, 8);
  assert.equal(isExpired({ exp_month: 12, exp_year: 2026 }, now), false);
  assert.equal(isExpired({ exp_month: 11, exp_year: 2026 }, now), true);
});
