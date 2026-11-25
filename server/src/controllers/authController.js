import { createToken } from '../middleware/auth.js';
import { loginUser, registerUser } from '../services/authService.js';

export async function register(request, response, next) {
  try {
    const { full_name, email, password, role, phone } = request.body;
    if (typeof full_name !== 'string' || typeof email !== 'string' || typeof password !== 'string' || !full_name.trim() || !email.trim() || !password) return response.status(400).json({ error: 'full_name, email, and password are required.' });
    if (password.length < 8) return response.status(400).json({ error: 'Password must be at least 8 characters.' });
    if (role && !['customer', 'driver'].includes(role)) return response.status(400).json({ error: 'Role must be customer or driver.' });
    const user = await registerUser({ full_name, email, password, role: role || 'customer', phone });
    return response.status(201).json({ user, token: createToken(user) });
  } catch (error) {
    if (error.code === '23505') return response.status(409).json({ error: 'An account with that email already exists.' });
    return next(error);
  }
}

export async function login(request, response, next) {
  try {
    const { email, password } = request.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) return response.status(400).json({ error: 'email and password are required.' });
    const user = await loginUser(email, password);
    if (!user) return response.status(401).json({ error: 'Email or password is incorrect.' });
    return response.json({ user, token: createToken(user) });
  } catch (error) { return next(error); }
}

export function me(request, response) {
  response.json({ user: request.user });
}
