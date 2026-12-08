// Demo card helpers. Everything here runs in the browser: the full number and
// the CVC are checked locally and only brand, last 4 and expiry reach the API.

export const TEST_CARDS = [
  { brand: 'visa', number: '4242 4242 4242 4242' },
  { brand: 'mastercard', number: '5555 5555 5555 4444' },
  { brand: 'amex', number: '3782 822463 10005' },
  { brand: 'discover', number: '6011 1111 1111 1117' },
];

export const BRAND_NAMES = { visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', discover: 'Discover', card: 'Card' };

export function cardBrand(digits) {
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'discover';
  return digits ? 'card' : '';
}

export function cardLength(brand) {
  return brand === 'amex' ? 15 : 16;
}

// Groups digits the way they are printed on the card (Amex is 4-6-5).
export function formatCardNumber(value) {
  const digits = String(value).replace(/\D/g, '');
  const brand = cardBrand(digits);
  const clipped = digits.slice(0, brand === 'amex' ? 15 : 19);
  const groups = brand === 'amex' ? [4, 6, 5] : [4, 4, 4, 4, 3];
  const parts = [];
  let index = 0;
  for (const size of groups) {
    if (index >= clipped.length) break;
    parts.push(clipped.slice(index, index + size));
    index += size;
  }
  return parts.join(' ');
}

// The check digit every real and test card number has (Luhn).
export function passesLuhn(digits) {
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (double) { digit *= 2; if (digit > 9) digit -= 9; }
    sum += digit;
    double = !double;
  }
  return digits.length >= 12 && sum % 10 === 0;
}

export function formatExpiry(value) {
  const digits = String(value).replace(/\D/g, '').slice(0, 4);
  if (digits.length === 1 && Number(digits) > 1) return `0${digits}`;
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

// Returns { card } ready for the API, or { error } with a message to show.
export function readCardForm({ number, expiry, cvc, name }, now = new Date()) {
  const digits = String(number).replace(/\D/g, '');
  const brand = cardBrand(digits);
  if (!digits || digits.length < cardLength(brand) || !passesLuhn(digits)) return { error: 'That card number is not valid. Try one of the test cards.' };
  const match = /^(\d{2})\/(\d{2})$/.exec(expiry);
  const month = match ? Number(match[1]) : 0;
  const year = match ? 2000 + Number(match[2]) : 0;
  if (!month || month > 12) return { error: 'Enter the expiration date as MM/YY.' };
  if (year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1)) return { error: 'This card has expired.' };
  if (!new RegExp(`^\\d{${brand === 'amex' ? 4 : 3}}$`).test(cvc)) return { error: `Enter the ${brand === 'amex' ? '4' : '3'}-digit security code.` };
  if (String(name).trim().length < 2) return { error: 'Enter the name on the card.' };
  return { card: { brand, last4: digits.slice(-4), exp_month: month, exp_year: year, holder_name: name.trim() } };
}
