import jwt from 'jsonwebtoken';

function getSecret() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is missing from server/.env');
  return process.env.JWT_SECRET;
}

export function createToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, email: user.email }, getSecret(), { expiresIn: '7d' });
}

export function requireAuth(request, response, next) {
  const header = request.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return response.status(401).json({ error: 'Authentication is required.' });
  try {
    request.user = jwt.verify(token, getSecret());
    return next();
  } catch {
    return response.status(401).json({ error: 'Your session is invalid or expired.' });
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
