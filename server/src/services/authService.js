import bcrypt from 'bcryptjs';
import supabase from '../config/supabase.js';
import { resolveGoogleAccount } from './googleAuth.js';

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Add server/.env credentials.');
}

export function publicUser(user) {
  const { password_hash: passwordHash, google_sub: googleSub, ...safeUser } = user;
  return { ...safeUser, google_linked: Boolean(googleSub), has_password: Boolean(passwordHash) };
}

export async function registerUser({ full_name, email, password, role = 'customer' }) {
  requireSupabase();
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);
  const { data, error } = await supabase.from('users').insert({
    full_name: full_name.trim().replace(/\s+/g, ' '), email: normalizedEmail, password_hash: passwordHash, role
  }).select('*').single();
  if (error) throw error;
  return publicUser(data);
}

export async function loginUser(email, password) {
  requireSupabase();
  const { data, error } = await supabase.from('users').select('*').eq('email', email.trim().toLowerCase()).eq('is_active', true).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (!data.password_hash) return { googleOnly: true }; // created with Google, has no password
  if (!(await bcrypt.compare(password, data.password_hash))) return null;
  return publicUser(data);
}

// Sign in (or sign up) with a verified Google profile. See resolveGoogleAccount.
export async function signInWithGoogle(profile, role) {
  requireSupabase();
  const [byGoogleResult, byEmailResult] = await Promise.all([
    supabase.from('users').select('*').eq('google_sub', profile.sub).maybeSingle(),
    supabase.from('users').select('*').eq('email', profile.email).maybeSingle(),
  ]);
  if (byGoogleResult.error) throw byGoogleResult.error;
  if (byEmailResult.error) throw byEmailResult.error;
  const decision = resolveGoogleAccount({ byGoogle: byGoogleResult.data, byEmail: byEmailResult.data, role });

  if (decision.action === 'login') return { user: publicUser(decision.user) };
  if (decision.action === 'link') {
    const now = new Date().toISOString();
    const { data, error } = await supabase.from('users').update({ google_sub: profile.sub, updated_at: now, email_verified_at: decision.user.email_verified_at || now }).eq('id', decision.user.id).select('*').single();
    if (error) throw error;
    return { user: publicUser(data), linked: true };
  }
  if (decision.action === 'create') {
    const { data, error } = await supabase.from('users').insert({ full_name: profile.full_name, email: profile.email, google_sub: profile.sub, password_hash: null, role, email_verified_at: new Date().toISOString() }).select('*').single();
    if (error) throw error;
    return { user: publicUser(data), created: true };
  }
  return decision; // needs_role, blocked, conflict, bad_role
}

export async function getUser(userId) {
  requireSupabase();
  const { data, error } = await supabase.from('users').select('*').eq('id', userId).eq('is_active', true).maybeSingle();
  if (error) throw error;
  return data ? publicUser(data) : null;
}
