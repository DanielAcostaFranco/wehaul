import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { adminCancelTrip, adminStats, listTrips, listUsers, setUserActive } from '../services/adminService.js';

const router = Router();
router.use(requireAuth, requireAdmin);
const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value));
const handle = (fn) => async (request, response, next) => { try { await fn(request, response); } catch (error) { next(error); } };

router.get('/stats', handle(async (_request, response) => { response.json({ data: await adminStats() }); }));
router.get('/users', handle(async (request, response) => { response.json({ data: await listUsers(request.query) }); }));
router.patch('/users/:id', handle(async (request, response) => {
  if (!isUuid(request.params.id)) return response.status(404).json({ error: 'User not found.' });
  if (typeof request.body?.is_active !== 'boolean') return response.status(400).json({ error: 'is_active must be true or false.' });
  return response.json({ data: await setUserActive(request.user.sub, request.params.id, request.body.is_active) });
}));
router.get('/trips', handle(async (request, response) => { response.json({ data: await listTrips(request.query) }); }));
router.post('/trips/:id/cancel', handle(async (request, response) => {
  if (!isUuid(request.params.id)) return response.status(404).json({ error: 'Trip not found.' });
  return response.json({ data: await adminCancelTrip(request.user.sub, request.params.id, request.body?.reason) });
}));

export default router;
