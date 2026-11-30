import { createToken } from '../middleware/auth.js';
import { getUser, loginUser, publicUser, registerUser, signInWithGoogle } from '../services/authService.js';
import { requestPasswordReset, resetPassword, sendVerificationEmail, verifyEmail } from '../services/accountEmail.js';
import { emailAvailable } from '../services/emailService.js';
import { checkPhoneVerification, smsProvider, startPhoneVerification } from '../services/phoneVerification.js';
import { GoogleAuthError, googleClientId, verifyGoogleCredential } from '../services/googleAuth.js';

export async function register(request, response, next) {
  try {
    const { full_name, email, password, role } = request.body;
    if (typeof full_name !== 'string' || typeof email !== 'string' || typeof password !== 'string' || !full_name.trim() || !email.trim() || !password) return response.status(400).json({ error: 'full_name, email, and password are required.' });
    const problem = validateSignup({ full_name, email, password });
    if (problem) return response.status(400).json({ error: problem });
    if (role && !['customer', 'driver'].includes(role)) return response.status(400).json({ error: 'Role must be customer or driver.' });
    // The phone number is added later and confirmed by text code (POST /api/auth/phone/*).
    const user = await registerUser({ full_name, email, password, role: role || 'customer' });
    // Welcome email with a confirmation link; a failure here must not block sign-up.
    sendVerificationEmail(user.id, { silent: true }).catch((error) => console.warn(`Verification email failed: ${error.message}`));
    return response.status(201).json({ user, token: createToken(user) });
  } catch (error) {
    if (error.code === '23505') return response.status(409).json({ error: 'An account with that email already exists.' });
    return next(error);
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Returns a message for the first problem, or null when the sign-up is valid.
export function validateSignup({ full_name, email, password }) {
  if (full_name.trim().length > 120) return 'Your name must be 120 characters or fewer.';
  if (email.trim().length > 255 || !EMAIL_PATTERN.test(email.trim())) return 'Enter a valid email address.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  // bcrypt only uses the first 72 bytes; longer passwords would be silently cut.
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Password must be 72 characters or fewer.';
  return null;
}

export async function login(request, response, next) {
  try {
    const { email, password } = request.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) return response.status(400).json({ error: 'email and password are required.' });
    const user = await loginUser(email, password);
    if (user?.googleOnly) return response.status(401).json({ error: 'This account signs in with Google. Use "Continue with Google".', code: 'USE_GOOGLE' });
    if (!user) return response.status(401).json({ error: 'Email or password is incorrect.' });
    return response.json({ user, token: createToken(user) });
  } catch (error) { return next(error); }
}

// POST /api/auth/google  { credential, role? }
// First-time Google users get { needs_role: true } and pick customer or driver.
export async function google(request, response, next) {
  try {
    const { credential, role } = request.body || {};
    const profile = await verifyGoogleCredential(credential);
    const result = await signInWithGoogle(profile, role);
    if (result.action === 'needs_role') return response.json({ needs_role: true, profile: { email: profile.email, full_name: profile.full_name } });
    if (result.action === 'bad_role') return response.status(400).json({ error: 'Role must be customer or driver.' });
    if (result.action === 'blocked') return response.status(403).json({ error: 'This account is disabled.' });
    if (result.action === 'conflict') return response.status(409).json({ error: 'This email is already linked to a different Google account.' });
    return response.status(result.created ? 201 : 200).json({ user: result.user, token: createToken(result.user), created: Boolean(result.created), linked: Boolean(result.linked) });
  } catch (error) {
    if (error instanceof GoogleAuthError) return response.status(error.status).json({ error: error.message });
    if (error.code === '23505') return response.status(409).json({ error: 'An account with that email already exists.' });
    return next(error);
  }
}

export function authConfig(request, response) {
  response.json({ google_client_id: googleClientId() || null, sms_provider: smsProvider(), email_available: emailAvailable() });
}

// POST /api/auth/phone/start { phone }  -> texts a 6-digit code (or a simulated SMS in demo mode)
export async function startPhone(request, response, next) {
  try { response.json({ data: await startPhoneVerification(request.user.sub, request.body?.phone) }); } catch (error) { next(error); }
}

// POST /api/auth/phone/check { phone, code } -> marks the phone verified
export async function checkPhone(request, response, next) {
  try { response.json({ data: await checkPhoneVerification(request.user.sub, request.body?.phone, request.body?.code) }); } catch (error) { next(error); }
}

// Fresh profile from the database (email/phone verification state, etc.).
export async function me(request, response, next) {
  try {
    const user = await getUser(request.user.sub);
    if (!user) return response.status(401).json({ error: 'Your session is invalid or expired.' });
    return response.json({ user });
  } catch (error) { return next(error); }
}

// POST /api/auth/password/forgot { email } -> emails a one-time reset link
export async function forgotPassword(request, response, next) {
  try {
    const email = request.body?.email;
    if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) return response.status(400).json({ error: 'Enter a valid email address.' });
    const result = await requestPasswordReset(email);
    return response.json({ message: 'If an account exists for that email, we sent a link to reset the password. Check your inbox and spam folder.', ...result });
  } catch (error) { return next(error); }
}

// POST /api/auth/password/reset { token, password } -> sets the password and signs in
export async function finishPasswordReset(request, response, next) {
  try {
    const { token, password } = request.body || {};
    if (typeof password !== 'string') return response.status(400).json({ error: 'Choose a new password.' });
    const problem = validateSignup({ full_name: 'x', email: 'a@b.co', password });
    if (problem) return response.status(400).json({ error: problem });
    const user = publicUser(await resetPassword(token, password));
    return response.json({ user, token: createToken(user) });
  } catch (error) { return next(error); }
}

// POST /api/auth/email/send (signed in) -> sends a new confirmation link
export async function resendVerification(request, response, next) {
  try { return response.json({ data: await sendVerificationEmail(request.user.sub) }); } catch (error) { return next(error); }
}

// POST /api/auth/email/verify { token }
export async function confirmEmail(request, response, next) {
  try { return response.json({ data: await verifyEmail(request.body?.token) }); } catch (error) { return next(error); }
}
