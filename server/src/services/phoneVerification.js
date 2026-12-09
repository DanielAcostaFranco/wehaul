import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import supabase from '../config/supabase.js';
import { emailAvailable, emailLayout, emailProvider, sendEmail } from './emailService.js';

// Confirming a user's phone number with a 6-digit code. Where the code goes:
// - email (default wherever email works): we email the code to the account's
//   address through Brevo. Real and free for every user; confirming it also
//   proves the email. On a laptop without Brevo the email is printed in the API
//   console and the code is returned so the app can show it.
// - twilio: Twilio Verify texts the code. Turned on by setting
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID (needs a
//   paid Twilio account; the free trial cannot send custom messages).
// - demo: only if neither works; the app shows the code on screen.

export const CODE_TTL_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
export const RESEND_SECONDS = 30;
export const MAX_SENDS_PER_HOUR = 5;

function httpError(statusCode, message, code, data) {
  return Object.assign(new Error(message), { statusCode, ...(code ? { code } : {}), ...(data ? { data } : {}) });
}

export function smsProvider(env = process.env) {
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID) return 'twilio';
  return emailAvailable(env) ? 'email' : 'demo';
}

// "daniel@gmail.com" -> "d•••l@gmail.com"
export function maskEmail(email) {
  const [name, domain] = String(email ?? '').split('@');
  if (!domain) return email;
  return `${name.length <= 2 ? name[0] : `${name[0]}•••${name[name.length - 1]}`}@${domain}`;
}

async function emailCode(user, code) {
  const { html, text } = emailLayout({
    title: 'Your WeHaul code',
    intro: `Hi ${user.full_name.split(' ')[0]}, use this code to confirm your phone number on WeHaul.`,
    code,
    outro: `It expires in ${CODE_TTL_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`,
  });
  await sendEmail({ to: user.email, subject: `${code} is your WeHaul code`, html, text });
}

// "(208) 555-0100", "+1 208 555 0100" -> "2085550100"; null if not a US number.
export function normalizeUsPhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  const local = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (local.length !== 10 || /^[01]/.test(local)) return null; // area codes never start with 0 or 1
  return local;
}

export const toE164 = (phone) => `+1${phone}`;

export function hashCode(userId, code) {
  return createHash('sha256').update(`${userId}:${code}`).digest('hex');
}

// Resend rules: wait RESEND_SECONDS between codes, at most MAX_SENDS_PER_HOUR an hour.
export function sendWindow(row, now = Date.now()) {
  if (!row) return { allowed: true, sendsInWindow: 1, windowStartedAt: new Date(now).toISOString() };
  const lastSent = row.last_sent_at ? Date.parse(row.last_sent_at) : 0;
  const waitSeconds = Math.ceil((lastSent + RESEND_SECONDS * 1000 - now) / 1000);
  if (waitSeconds > 0) return { allowed: false, retryIn: waitSeconds, reason: 'cooldown' };
  const windowStart = row.window_started_at ? Date.parse(row.window_started_at) : 0;
  const inWindow = now - windowStart < 60 * 60 * 1000;
  const sends = inWindow ? Number(row.sends_in_window || 0) : 0;
  if (sends >= MAX_SENDS_PER_HOUR) return { allowed: false, retryIn: Math.ceil((windowStart + 3600 * 1000 - now) / 1000), reason: 'hourly' };
  return { allowed: true, sendsInWindow: sends + 1, windowStartedAt: inWindow ? row.window_started_at : new Date(now).toISOString() };
}

// Demo-mode check. Returns 'ok' | 'expired' | 'too_many' | 'wrong' | 'missing'.
export function checkDemoCode(row, userId, code, now = Date.now()) {
  if (!row?.code_hash) return 'missing';
  if (row.attempts >= MAX_ATTEMPTS) return 'too_many';
  if (!row.expires_at || Date.parse(row.expires_at) <= now) return 'expired';
  if (!/^\d{6}$/.test(String(code ?? ''))) return 'wrong';
  const expected = Buffer.from(row.code_hash, 'hex');
  const actual = Buffer.from(hashCode(userId, code), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? 'ok' : 'wrong';
}

async function twilioRequest(path, params, fetchImpl = fetch) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_VERIFY_SERVICE_SID: service } = process.env;
  const response = await fetchImpl(`https://verify.twilio.com/v2/Services/${service}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    // 21608: trial accounts can only text numbers verified in the Twilio console.
    if (body.code === 21608 || body.code === 21614) throw httpError(400, 'This number can\'t receive texts from our SMS trial yet. Use a number added in Twilio, or ask the WeHaul team.', 'SMS_UNREACHABLE');
    if (body.code === 60200) throw httpError(400, 'That phone number is not valid.', 'INVALID_PHONE');
    if (body.code === 60202 || body.code === 60203) throw httpError(429, 'Too many attempts. Wait a few minutes and request a new code.', 'TOO_MANY_ATTEMPTS');
    if (response.status === 404 && path === 'VerificationCheck') return { status: 'expired' };
    console.error(`Twilio Verify error ${response.status}: ${body.code} ${body.message}`);
    throw Object.assign(httpError(502, 'We could not send the text right now. Try again in a minute.', 'SMS_FAILED'), { expose: true });
  }
  return body;
}

export async function startPhoneVerification(userId, rawPhone, { now = Date.now() } = {}) {
  const phone = normalizeUsPhone(rawPhone);
  if (!phone) throw httpError(400, 'Enter a valid 10-digit US mobile number.', 'INVALID_PHONE');
  const { data: user, error: userError } = await supabase.from('users').select('full_name, email, phone, phone_verified_at').eq('id', userId).single();
  if (userError) throw userError;
  if (user.phone === phone && user.phone_verified_at) return { status: 'already_verified', phone };

  const { data: row, error: rowError } = await supabase.from('phone_verifications').select('*').eq('user_id', userId).maybeSingle();
  if (rowError) throw rowError;
  const window = sendWindow(row, now);
  if (!window.allowed) {
    throw httpError(429, window.reason === 'cooldown' ? `Wait ${window.retryIn} seconds before requesting another code.` : 'Too many codes requested. Try again later.', 'RESEND_LIMIT', { retry_in: window.retryIn });
  }

  const provider = smsProvider();
  let demoCode = null;
  let codeHash = null;
  if (provider === 'twilio') {
    await twilioRequest('Verifications', { To: toE164(phone), Channel: 'sms' });
  } else {
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    codeHash = hashCode(userId, code);
    if (provider === 'email') await emailCode(user, code);
    // Shown in the app only when no real message goes out (demo, or email on a laptop).
    if (provider === 'demo' || emailProvider() === 'demo') demoCode = code;
  }
  const sentAt = new Date(now).toISOString();
  const { error } = await supabase.from('phone_verifications').upsert({
    user_id: userId, phone, provider, code_hash: codeHash,
    expires_at: new Date(now + CODE_TTL_MINUTES * 60000).toISOString(),
    attempts: 0, last_sent_at: sentAt, sends_in_window: window.sendsInWindow, window_started_at: window.windowStartedAt,
  }, { onConflict: 'user_id' });
  if (error) throw error;
  return { status: 'sent', provider, phone, ...(provider === 'email' ? { sent_to: maskEmail(user.email) } : {}), expires_in: CODE_TTL_MINUTES * 60, resend_in: RESEND_SECONDS, ...(demoCode ? { demo_code: demoCode } : {}) };
}

export async function checkPhoneVerification(userId, rawPhone, code, { now = Date.now() } = {}) {
  const phone = normalizeUsPhone(rawPhone);
  if (!phone) throw httpError(400, 'Enter a valid 10-digit US mobile number.', 'INVALID_PHONE');
  const cleanCode = String(code ?? '').replace(/\D/g, '');
  if (cleanCode.length !== 6) throw httpError(400, 'Enter the 6-digit code.', 'INVALID_CODE');

  const { data: row, error: rowError } = await supabase.from('phone_verifications').select('*').eq('user_id', userId).maybeSingle();
  if (rowError) throw rowError;
  if (!row || row.phone !== phone) throw httpError(400, 'Request a code for this number first.', 'NO_CODE');

  let result;
  if (row.provider === 'twilio') {
    if (row.attempts >= MAX_ATTEMPTS) result = 'too_many';
    else if (Date.parse(row.expires_at) <= now) result = 'expired';
    else {
      const check = await twilioRequest('VerificationCheck', { To: toE164(phone), Code: cleanCode });
      result = check.status === 'approved' ? 'ok' : check.status === 'expired' ? 'expired' : 'wrong';
    }
  } else {
    result = checkDemoCode(row, userId, cleanCode, now);
  }

  if (result !== 'ok') {
    if (result === 'wrong') await supabase.from('phone_verifications').update({ attempts: row.attempts + 1 }).eq('user_id', userId);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    if (result === 'expired') throw httpError(400, 'That code expired. Request a new one.', 'CODE_EXPIRED');
    if (result === 'too_many' || left <= 0) throw httpError(429, 'Too many wrong codes. Request a new one.', 'TOO_MANY_ATTEMPTS');
    throw httpError(400, `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`, 'WRONG_CODE');
  }

  const verifiedAt = new Date(now).toISOString();
  // A code that arrived by email also proves the user owns the account's email.
  const emailProof = row.provider === 'email' ? { email_verified_at: verifiedAt } : {};
  if (emailProof.email_verified_at) {
    const { data: current } = await supabase.from('users').select('email_verified_at').eq('id', userId).single();
    if (current?.email_verified_at) delete emailProof.email_verified_at;
  }
  const { data: user, error } = await supabase.from('users').update({ phone, phone_verified_at: verifiedAt, ...emailProof, updated_at: verifiedAt }).eq('id', userId).select('id, phone, phone_verified_at, email_verified_at').single();
  if (error) throw error;
  await supabase.from('phone_verifications').delete().eq('user_id', userId);
  return user;
}

export async function isPhoneVerified(userId, phone) {
  const { data, error } = await supabase.from('users').select('phone, phone_verified_at').eq('id', userId).single();
  if (error) throw error;
  return Boolean(data.phone_verified_at) && data.phone === phone;
}
