import supabase from '../config/supabase.js';

// Saved demo cards. Payments are simulated, so this only stores what a receipt
// needs: brand, last 4 digits, expiry and the name on the card. The full number
// and the CVC are checked in the browser and never sent to the API.

export const CARD_BRANDS = Object.freeze({ visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', discover: 'Discover', card: 'Card' });
export const MAX_CARDS = 5;
const CARD_COLUMNS = 'id, brand, last4, exp_month, exp_year, holder_name, is_default, created_at';
const MISSING_TABLE = ['42P01', 'PGRST205'];

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, expose: true, ...(code ? { code } : {}) });
}

export function cardLabel(card) {
  return `${CARD_BRANDS[card.brand] || 'Card'} •••• ${card.last4}`;
}

export function isExpired(card, now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return card.exp_year < year || (card.exp_year === year && card.exp_month < month);
}

// Validates the card fields sent by the browser. Throws a 400 on bad values.
export function readCard(body = {}) {
  const brand = String(body.brand || '').toLowerCase();
  const last4 = String(body.last4 || '');
  const expMonth = Number(body.exp_month);
  const rawYear = Number(body.exp_year);
  const expYear = rawYear < 100 ? 2000 + rawYear : rawYear;
  const holder = String(body.holder_name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!Object.hasOwn(CARD_BRANDS, brand)) throw httpError(400, 'We could not tell which kind of card this is.', 'CARD_INVALID');
  if (!/^\d{4}$/.test(last4)) throw httpError(400, 'Enter a valid card number.', 'CARD_INVALID');
  if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12 || !Number.isInteger(expYear) || expYear > 2100) {
    throw httpError(400, 'Enter a valid expiration date (MM/YY).', 'CARD_INVALID');
  }
  const card = { brand, last4, exp_month: expMonth, exp_year: expYear, holder_name: holder || null };
  if (isExpired(card)) throw httpError(400, 'This card has expired.', 'CARD_EXPIRED');
  return card;
}

export async function listCards(userId) {
  const { data, error } = await supabase.from('payment_cards').select(CARD_COLUMNS).eq('user_id', userId)
    .order('is_default', { ascending: false }).order('created_at', { ascending: true });
  if (error) {
    if (MISSING_TABLE.includes(error.code)) return []; // migration not run yet
    throw error;
  }
  return data.map((card) => ({ ...card, label: cardLabel(card), expired: isExpired(card) }));
}

export async function addCard(userId, body) {
  const card = readCard(body);
  const existing = await listCards(userId);
  if (existing.length >= MAX_CARDS) throw httpError(400, `You can save up to ${MAX_CARDS} cards. Remove one first.`, 'TOO_MANY_CARDS');
  const makeDefault = existing.length === 0 || body.make_default === true;
  if (makeDefault && existing.length) await clearDefault(userId);
  const { error } = await supabase.from('payment_cards').insert({ ...card, user_id: userId, is_default: makeDefault });
  if (error) throw error;
  return listCards(userId);
}

async function clearDefault(userId) {
  const { error } = await supabase.from('payment_cards').update({ is_default: false }).eq('user_id', userId).eq('is_default', true);
  if (error) throw error;
}

export async function setDefaultCard(userId, cardId) {
  await findCard(userId, cardId);
  await clearDefault(userId);
  const { error } = await supabase.from('payment_cards').update({ is_default: true }).eq('id', cardId).eq('user_id', userId);
  if (error) throw error;
  return listCards(userId);
}

export async function removeCard(userId, cardId) {
  const card = await findCard(userId, cardId);
  const { error } = await supabase.from('payment_cards').delete().eq('id', cardId).eq('user_id', userId);
  if (error) throw error;
  const rest = await listCards(userId);
  if (card.is_default && rest.length) return setDefaultCard(userId, rest[0].id);
  return rest;
}

// The card a trip is paid with. Must belong to the customer and not be expired.
export async function findCard(userId, cardId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(cardId || ''))) throw httpError(400, 'Choose one of your saved cards.', 'CARD_NOT_FOUND');
  const { data, error } = await supabase.from('payment_cards').select(CARD_COLUMNS).eq('id', cardId).eq('user_id', userId).maybeSingle();
  if (error && !MISSING_TABLE.includes(error.code)) throw error;
  if (!data) throw httpError(404, 'That card is no longer saved. Choose another payment method.', 'CARD_NOT_FOUND');
  return data;
}
