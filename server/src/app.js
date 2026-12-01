import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import tripRoutes from './routes/tripRoutes.js';
import authRoutes from './routes/authRoutes.js';
import driverRoutes from './routes/driverRoutes.js';
import geoRoutes from './routes/geoRoutes.js';
import accountRoutes from './routes/accountRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import pushRoutes from './routes/pushRoutes.js';
import { captureClientError } from './monitoring.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import { streamEvents } from './controllers/tripController.js';

const app = express();
// Render (and most hosts) put the API behind one proxy; this makes request.ip the real client IP.
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// Rate limits per IP. Login/sign-up are strict to stop password guessing;
// quotes call the routing service, so they are limited too.
const limitJson = (message) => ({ standardHeaders: 'draft-7', legacyHeaders: false, handler: (_request, response, _next, options) => response.status(options.statusCode).json({ error: message, code: 'RATE_LIMITED' }) });
// Failed sign-ins per account (IP + email), so one person guessing passwords on a
// shared campus network does not lock everyone else out.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true,
  keyGenerator: (request) => `${request.ip}|${String(request.body?.email || '').trim().toLowerCase()}`,
  ...limitJson('Too many failed sign-in attempts for this account. Wait 15 minutes and try again.'),
});
// Looser cap per IP for every sign-in / sign-up attempt.
const authIpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.AUTH_RATE_LIMIT) || 100, ...limitJson('Too many sign-in attempts from this network. Wait 15 minutes and try again.') });
const quoteLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, ...limitJson('Too many price checks. Wait a minute and try again.') });
// Address search runs while typing (debounced), so allow a steady stream.
const geoLimiter = rateLimit({ windowMs: 60 * 1000, limit: 90, ...limitJson('Too many address searches. Wait a minute and try again.') });
const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 300, ...limitJson('Too many requests. Slow down and try again in a minute.') });

const allowedOrigins = (process.env.CORS_ORIGIN || '').split(',').map((origin) => origin.trim()).filter(Boolean);
app.use(cors(allowedOrigins.length ? { origin: allowedOrigins } : undefined));
app.use(express.json({ limit: '20kb' }));

app.get('/', (_request, response) => {
  response.json({ status: 'ok', service: 'wehaul-api', message: 'WeHaul API is running.' });
});

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'wehaul-api' });
});

app.get('/api/events', requireAuth, requireRole('customer', 'driver'), streamEvents);
app.use('/api', apiLimiter);
app.use(['/api/auth/login', '/api/auth/register', '/api/auth/google', '/api/auth/password', '/api/auth/email'], authIpLimiter);
app.use('/api/auth/login', loginLimiter);
app.use('/api/trips/quote', quoteLimiter);
app.use('/api/geo', geoLimiter, geoRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/driver', driverRoutes);
app.use(['/api/account/password', '/api/account/email', '/api/account/delete'], authIpLimiter);
app.use('/api/account', accountRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/push', pushRoutes);

// Crashes in the browser are reported here and forwarded to Sentry.
const clientErrorLimiter = rateLimit({ windowMs: 60 * 1000, limit: 10, ...limitJson('Too many reports.') });
app.post('/api/client-errors', clientErrorLimiter, (request, response) => {
  const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
  const report = { message: text(request.body?.message, 500) || 'Browser error', stack: text(request.body?.stack, 4000), url: text(request.body?.url, 300).split('?')[0], userAgent: text(request.headers['user-agent'], 300) };
  console.warn(`Browser error: ${report.message} at ${report.url}`);
  captureClientError(report);
  response.status(204).end();
});
app.use(errorHandler);

export default app;
