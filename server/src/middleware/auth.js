import jwt from 'jsonwebtoken';
import supabase from '../config/supabase.js';

function getSecret() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is missing from server/.env');
  return process.env.JWT_SECRET;
}

export function createToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, email: user.email }, getSecret(), { expiresIn: '7d' });
}

// Tokens last 7 days, so each request also checks that the account is still
// active (not suspended or deleted). Cached briefly to avoid a query per request.
const STATUS_TTL_MS = 30 * 1000;
const statusCache = new Map(); // userId -> { active, admin, expires }

export function forgetUserStatus(userId) {
  statusCache.delete(userId);
}

export async function accountStatus(userId) {
  const hit = statusCache.get(userId);
  if (hit && hit.expires > Date.now()) return hit;
  if (!supabase) return { active: true, admin: false };
  const { data, error } = await supabase.from('users').select('is_active, is_admin').eq('id', userId).maybeSingle();
  if (error) throw error;
  const status = { active: Boolean(data?.is_active), admin: Boolean(data?.is_admin), expires: Date.now() + STATUS_TTL_MS };
  statusCache.set(userId, status);
  if (statusCache.size > 5000) statusCache.delete(statusCache.keys().next().value);
  return status;
}

export async function requireAuth(request, response, next) {
  const header = request.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return response.status(401).json({ error: 'Authentication is required.' });
  try {
    request.user = jwt.verify(token, getSecret());
  } catch {
    return response.status(401).json({ error: 'Your session is invalid or expired.' });
  }
  try {
    const status = await accountStatus(request.user.sub);
    if (!status.active) return response.status(401).json({ error: 'This account is no longer active.', code: 'ACCOUNT_INACTIVE' });
    request.user.is_admin = status.admin;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRole(...roles) {
  return (request, response, next) => {
    if (!request.user || !roles.includes(request.user.role)) {
      return response.status(403).json({ error: 'You do not have permission for this action.' });
    }
    return next();
  };
}

export function requireAdmin(request, response, next) {
  if (!request.user?.is_admin) return response.status(403).json({ error: 'You do not have permission for this action.' });
  return next();
}
