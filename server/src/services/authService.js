import bcrypt from 'bcryptjs';
import supabase from '../config/supabase.js';

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Add server/.env credentials.');
}

function publicUser(user) {
  const { password_hash: _passwordHash, ...safeUser } = user;
  return safeUser;
}

export async function registerUser({ full_name, email, password, role = 'customer', phone }) {
  requireSupabase();
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);
  const { data, error } = await supabase.from('users').insert({
    full_name: full_name.trim(), email: normalizedEmail, password_hash: passwordHash, role, phone: phone || null
  }).select('*').single();
  if (error) throw error;
  return publicUser(data);
}

export async function loginUser(email, password) {
  requireSupabase();
  const { data, error } = await supabase.from('users').select('*').eq('email', email.trim().toLowerCase()).eq('is_active', true).maybeSingle();
  if (error) throw error;
  if (!data || !(await bcrypt.compare(password, data.password_hash))) return null;
  return publicUser(data);
}
