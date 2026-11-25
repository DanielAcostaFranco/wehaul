import express from 'express';
import cors from 'cors';
import tripRoutes from './routes/tripRoutes.js';
import authRoutes from './routes/authRoutes.js';
import driverRoutes from './routes/driverRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import { streamEvents } from './controllers/tripController.js';

const app = express();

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
app.use('/api/trips', tripRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/driver', driverRoutes);
app.use(errorHandler);

export default app;
