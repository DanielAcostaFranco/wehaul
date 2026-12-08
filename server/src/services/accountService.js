import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import supabase from '../config/supabase.js';
import { consumeToken, issueToken, recentLinkCount, MAX_LINKS_PER_HOUR } from './accountEmail.js';
import { appUrl, emailAvailable, emailLayout, isLocalDevelopment, sendEmail } from './emailService.js';
import { PHOTO_BUCKET } from './photos.js';
import { publicUser } from './authService.js';
import { forgetUserStatus } from '../middleware/auth.js';

// The signed-in person's own account: name, password, email, deletion.

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ACTIVE_STATUSES = ['requested', 'accepted', 'en_route', 'picked_up'];
export const EMAIL_CHANGE_TTL_HOURS = 24;

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, expose: true, ...(code ? { code } : {}) });
}

async function loadUser(userId) {
  const { data, error } = await supabase.from('users').select('*').eq('id', userId).eq('is_active', true).maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(401, 'Your session is invalid or expired.');
  return data;
}

// Password accounts confirm sensitive changes with their current password.
async function confirmPassword(user, password) {
  if (!user.password_hash) return; // Google-only accounts: the signed-in session is the proof
  if (typeof password !== 'string' || !password || !(await bcrypt.compare(password, user.password_hash))) {
    throw httpError(403, 'Your current password is not correct.', 'WRONG_PASSWORD');
  }
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Use at least 8 characters.';
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Password must be 72 characters or fewer.';
  return null;
}

export async function updateProfile(userId, { full_name }) {
  const name = typeof full_name === 'string' ? full_name.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw httpError(400, 'Enter your name.');
  if (name.length > 120) throw httpError(400, 'Your name must be 120 characters or fewer.');
  const { data, error } = await supabase.from('users').update({ full_name: name, updated_at: new Date().toISOString() }).eq('id', userId).select('*').single();
  if (error) throw error;
  return publicUser(data);
}

export async function changePassword(userId, { current_password, new_password }) {
  const user = await loadUser(userId);
  await confirmPassword(user, current_password);
  const problem = validatePassword(new_password);
  if (problem) throw httpError(400, problem);
  const { error } = await supabase.from('users').update({ password_hash: await bcrypt.hash(new_password, 10), updated_at: new Date().toISOString() }).eq('id', userId);
  if (error) throw error;
  await supabase.from('auth_tokens').update({ used_at: new Date().toISOString() }).eq('user_id', userId).eq('purpose', 'password_reset').is('used_at', null);
  return { had_password: Boolean(user.password_hash) };
}

// Sends a confirmation link to the NEW address; the email changes only after it is opened.
export async function requestEmailChange(userId, { new_email, password }) {
  const user = await loadUser(userId);
  await confirmPassword(user, password);
  const email = String(new_email || '').trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length > 255) throw httpError(400, 'Enter a valid email address.');
  if (email === user.email) throw httpError(400, 'That is already your email.');
  if (!emailAvailable()) throw httpError(503, 'Changing your email is not available yet.', 'EMAIL_UNAVAILABLE');
  const { data: taken, error: takenError } = await supabase.from('users').select('id').eq('email', email).maybeSingle();
  if (takenError) throw takenError;
  if (taken) throw httpError(409, 'Another account already uses that email.', 'EMAIL_TAKEN');
  if ((await recentLinkCount(userId, 'email_change')) >= MAX_LINKS_PER_HOUR) throw httpError(429, 'Too many requests. Try again in an hour.', 'RESEND_LIMIT');
  await supabase.from('users').update({ pending_email: email }).eq('id', userId);
  const token = await issueToken(userId, 'email_change', EMAIL_CHANGE_TTL_HOURS * 3600000);
  const link = `${appUrl()}/?email-change=${token}`;
  const { html, text } = emailLayout({
    title: 'Confirm your new email',
    intro: `Hi ${user.full_name.split(' ')[0]}, confirm that you want to use this address for your WeHaul account. Until you do, your old email keeps working.`,
    buttonLabel: 'Use this email',
    link,
    outro: `The link expires in ${EMAIL_CHANGE_TTL_HOURS} hours. If you didn't ask for this, ignore this email.`,
  });
  await sendEmail({ to: email, subject: 'Confirm your new WeHaul email', html, text });
  return { pending_email: email, ...(isLocalDevelopment() ? { dev_link: link } : {}) };
}

export async function confirmEmailChange(token) {
  const userId = await consumeToken(token, 'email_change');
  const user = await loadUser(userId);
  if (!user.pending_email) throw httpError(400, 'There is no email change to confirm.', 'INVALID_LINK');
  const now = new Date().toISOString();
  const { data, error } = await supabase.from('users').update({ email: user.pending_email, pending_email: null, email_verified_at: now, updated_at: now }).eq('id', userId).select('*').single();
  if (error?.code === '23505') throw httpError(409, 'Another account started using that email. Try a different one.', 'EMAIL_TAKEN');
  if (error) throw error;
  return publicUser(data);
}

// "Delete my account": personal data is erased and sign-in is disabled. The
// account row stays (anonymized) so the other person's trip history is kept.
export async function deleteAccount(userId, { password, confirm }) {
  const user = await loadUser(userId);
  if (user.password_hash) await confirmPassword(user, password);
  else if (confirm !== 'DELETE') throw httpError(400, 'Type DELETE to confirm.', 'CONFIRM_REQUIRED');
  const { data: active, error: activeError } = await supabase.from('trips').select('id').or(`customer_id.eq.${userId},driver_id.eq.${userId}`).in('status', ACTIVE_STATUSES).limit(1).maybeSingle();
  if (activeError) throw activeError;
  if (active) throw httpError(409, 'Finish or cancel your active trip before deleting your account.', 'ACTIVE_TRIP_EXISTS');

  const { data: files } = await supabase.storage.from(PHOTO_BUCKET).list(userId, { limit: 1000 });
  if (files?.length) await supabase.storage.from(PHOTO_BUCKET).remove(files.map((file) => `${userId}/${file.name}`));
  for (const table of ['driver_profiles', 'phone_verifications', 'auth_tokens', 'push_subscriptions', 'payment_cards']) {
    const { error } = await supabase.from(table).delete().eq('user_id', userId);
    if (error && !['42P01', 'PGRST205'].includes(error.code)) throw error; // table not created yet
  }
  await supabase.from('vehicles').update({ is_active: false, license_plate: null, plate_state: null }).eq('driver_id', userId);
  const now = new Date().toISOString();
  const { error } = await supabase.from('users').update({
    full_name: 'Deleted user', email: `deleted-${userId}@deleted.wehaul`, pending_email: null, phone: null, phone_verified_at: null,
    email_verified_at: null, google_sub: null, password_hash: await bcrypt.hash(randomBytes(24).toString('hex'), 10), is_active: false, is_admin: false, updated_at: now,
  }).eq('id', userId);
  if (error) throw error;
  forgetUserStatus(userId);
  return { deleted: true };
}
