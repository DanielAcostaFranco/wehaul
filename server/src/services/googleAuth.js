import { OAuth2Client } from 'google-auth-library';

// Google sign-in: the browser gets a signed ID token from Google and sends it here.
// We verify it with Google's public keys before trusting anything inside it.

let client = null;

export function googleClientId() {
  return process.env.GOOGLE_CLIENT_ID || '';
}

export class GoogleAuthError extends Error {
  constructor(message, status = 401) {
    super(message);
    this.status = status;
  }
}

export async function verifyGoogleCredential(credential) {
  const clientId = googleClientId();
  if (!clientId) throw new GoogleAuthError('Google sign-in is not set up on this server.', 503);
  if (typeof credential !== 'string' || credential.length < 20 || credential.length > 5000) throw new GoogleAuthError('Google sign-in failed. Please try again.', 400);
  client ||= new OAuth2Client(clientId);
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    throw new GoogleAuthError('Google sign-in expired or is invalid. Please try again.');
  }
  return profileFromPayload(payload);
}

// Only a verified Google email may be linked to, or create, a WeHaul account.
export function profileFromPayload(payload) {
  if (!payload?.sub || !payload.email) throw new GoogleAuthError('Google did not share an email address for this account.');
  if (payload.email_verified !== true && payload.email_verified !== 'true') throw new GoogleAuthError('Verify your Google email address first, then try again.', 403);
  const email = String(payload.email).trim().toLowerCase();
  const fullName = String(payload.name || [payload.given_name, payload.family_name].filter(Boolean).join(' ') || email.split('@')[0]).trim().slice(0, 120);
  return { sub: String(payload.sub), email, full_name: fullName };
}

// Decide what to do with a verified Google profile.
//  - byGoogle: user already linked to this Google account
//  - byEmail:  user with the same email (signed up with a password before)
export function resolveGoogleAccount({ byGoogle, byEmail, role }) {
  const existing = byGoogle || byEmail;
  if (existing) {
    if (existing.is_active === false) return { action: 'blocked' };
    if (byGoogle) return { action: 'login', user: byGoogle };
    if (byEmail.google_sub) return { action: 'conflict' }; // email belongs to another Google account
    return { action: 'link', user: byEmail };
  }
  if (!role) return { action: 'needs_role' };
  if (!['customer', 'driver'].includes(role)) return { action: 'bad_role' };
  return { action: 'create' };
}
