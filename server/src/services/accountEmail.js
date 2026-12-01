import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import supabase from '../config/supabase.js';
import { appUrl, emailAvailable, emailLayout, isLocalDevelopment, sendEmail } from './emailService.js';

// Password reset and email verification with one-time links.

export const RESET_TTL_MINUTES = 60;
export const VERIFY_TTL_HOURS = 48;
export const MAX_LINKS_PER_HOUR = 3;

// Messages here are meant for the user, including the 503 "email not set up yet".
function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, expose: true, ...(code ? { code } : {}) });
}

export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

// Pure check so it can be unit tested. Returns 'ok' | 'missing' | 'used' | 'expired'.
export function tokenState(row, now = Date.now()) {
  if (!row) return 'missing';
  if (row.used_at) return 'used';
  if (Date.parse(row.expires_at) <= now) return 'expired';
  return 'ok';
}

export async function recentLinkCount(userId, purpose) {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error } = await supabase.from('auth_tokens').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('purpose', purpose).gte('created_at', since);
  if (error) throw error;
  return count || 0;
}

export async function issueToken(userId, purpose, ttlMs) {
  const now = new Date().toISOString();
  // Only the newest link works.
  const { error: oldError } = await supabase.from('auth_tokens').update({ used_at: now }).eq('user_id', userId).eq('purpose', purpose).is('used_at', null);
  if (oldError) throw oldError;
  const token = newToken();
  const { error } = await supabase.from('auth_tokens').insert({ user_id: userId, purpose, token_hash: hashToken(token), expires_at: new Date(Date.now() + ttlMs).toISOString() });
  if (error) throw error;
  return token;
}

// Marks the token used (once only) and returns its user id.
export async function consumeToken(token, purpose) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) throw httpError(400, 'This link is not valid.', 'INVALID_LINK');
  const { data: row, error } = await supabase.from('auth_tokens').select('*').eq('token_hash', hashToken(token)).eq('purpose', purpose).maybeSingle();
  if (error) throw error;
  const state = tokenState(row);
  if (state === 'missing') throw httpError(400, 'This link is not valid.', 'INVALID_LINK');
  if (state === 'used') throw httpError(400, 'This link was already used. Request a new one.', 'LINK_USED');
  if (state === 'expired') throw httpError(400, 'This link expired. Request a new one.', 'LINK_EXPIRED');
  const { data: claimed, error: claimError } = await supabase.from('auth_tokens').update({ used_at: new Date().toISOString() }).eq('id', row.id).is('used_at', null).select('user_id').maybeSingle();
  if (claimError) throw claimError;
  if (!claimed) throw httpError(400, 'This link was already used. Request a new one.', 'LINK_USED');
  return claimed.user_id;
}

const devLink = (link) => (isLocalDevelopment() ? { dev_link: link } : {});

// Always answers the same way, so nobody can learn which emails have accounts.
export async function requestPasswordReset(email) {
  if (!emailAvailable()) throw httpError(503, 'Password reset by email is not available yet. Contact the WeHaul team.', 'EMAIL_UNAVAILABLE');
  const normalized = String(email || '').trim().toLowerCase();
  const { data: user, error } = await supabase.from('users').select('id, full_name, email, is_active').eq('email', normalized).maybeSingle();
  if (error) throw error;
  if (!user || !user.is_active || (await recentLinkCount(user.id, 'password_reset')) >= MAX_LINKS_PER_HOUR) return {};
  const token = await issueToken(user.id, 'password_reset', RESET_TTL_MINUTES * 60000);
  const link = `${appUrl()}/?reset=${token}`;
  const { html, text } = emailLayout({
    title: 'Reset your password',
    intro: `Hi ${user.full_name.split(' ')[0]}, we got a request to reset the password for your WeHaul account. The link works once and expires in ${RESET_TTL_MINUTES} minutes.`,
    buttonLabel: 'Choose a new password',
    link,
    outro: "If you didn't ask for this, you can ignore this email. Your password stays the same.",
  });
  await sendEmail({ to: user.email, subject: 'Reset your WeHaul password', html, text });
  return devLink(link);
}

export async function resetPassword(token, password) {
  const userId = await consumeToken(token, 'password_reset');
  const passwordHash = await bcrypt.hash(password, 10);
  const now = new Date().toISOString();
  // Opening the emailed link also proves the address belongs to them.
  const { data: user, error } = await supabase.from('users').update({ password_hash: passwordHash, updated_at: now }).eq('id', userId).select('*').single();
  if (error) throw error;
  if (!user.email_verified_at) await supabase.from('users').update({ email_verified_at: now }).eq('id', userId);
  await supabase.from('auth_tokens').update({ used_at: now }).eq('user_id', userId).eq('purpose', 'password_reset').is('used_at', null);
  return { ...user, email_verified_at: user.email_verified_at || now };
}

export async function sendVerificationEmail(userId, { silent = false } = {}) {
  if (!emailAvailable()) {
    if (silent) return {};
    throw httpError(503, 'Email verification is not available yet.', 'EMAIL_UNAVAILABLE');
  }
  const { data: user, error } = await supabase.from('users').select('id, full_name, email, email_verified_at').eq('id', userId).single();
  if (error) throw error;
  if (user.email_verified_at) return { status: 'already_verified' };
  if ((await recentLinkCount(userId, 'email_verify')) >= MAX_LINKS_PER_HOUR) throw httpError(429, 'We already sent you a few links. Check your inbox and spam folder, or try again in an hour.', 'RESEND_LIMIT');
  const token = await issueToken(userId, 'email_verify', VERIFY_TTL_HOURS * 3600000);
  const link = `${appUrl()}/?verify=${token}`;
  const { html, text } = emailLayout({
    title: 'Confirm your email',
    intro: `Welcome to WeHaul, ${user.full_name.split(' ')[0]}! Confirm this is your email so you can recover your account if you ever forget your password.`,
    buttonLabel: 'Confirm my email',
    link,
    outro: `The link expires in ${VERIFY_TTL_HOURS} hours. If you didn't create a WeHaul account, you can ignore this email.`,
  });
  await sendEmail({ to: user.email, subject: 'Confirm your WeHaul email', html, text });
  return { status: 'sent', ...devLink(link) };
}

export async function verifyEmail(token) {
  const userId = await consumeToken(token, 'email_verify');
  const now = new Date().toISOString();
  const { data, error } = await supabase.from('users').update({ email_verified_at: now }).eq('id', userId).select('id, email, email_verified_at').single();
  if (error) throw error;
  return data;
}
