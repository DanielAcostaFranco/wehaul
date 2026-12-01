import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { completeOnboarding, getDriverProfile, getPhoneStatus, publicProfile, setDriverOnline, updateDriverSettings } from '../services/driverService.js';
import { getVehicles } from '../services/tripService.js';

const router = Router();
router.use(requireAuth, requireRole('driver'));

// GET /api/driver/profile  -> onboarding status, area, online state, vehicles
router.get('/profile', async (request, response, next) => {
  try {
    const [profile, vehicles, phone] = await Promise.all([getDriverProfile(request.user.sub), getVehicles(request.user.sub), getPhoneStatus(request.user.sub)]);
    response.json({ data: { ...publicProfile(profile), ...phone, vehicles } });
  } catch (error) { next(error); }
});

// POST /api/driver/onboarding  -> phone, area, vehicle, license, consents
router.post('/onboarding', async (request, response, next) => {
  try {
    const result = await completeOnboarding(request.user.sub, request.body || {});
    response.status(201).json({ data: result });
  } catch (error) { next(error); }
});

// PATCH /api/driver/profile { home_city, home_lat, home_lng, service_radius_miles } and/or { license }
router.patch('/profile', async (request, response, next) => {
  try { response.json({ data: await updateDriverSettings(request.user.sub, request.body || {}) }); } catch (error) { next(error); }
});

// PATCH /api/driver/status { online: boolean }
router.patch('/status', async (request, response, next) => {
  try {
    if (typeof request.body?.online !== 'boolean') return response.status(400).json({ error: 'online must be true or false.' });
    return response.json({ data: await setDriverOnline(request.user.sub, request.body.online) });
  } catch (error) { return next(error); }
});

export default router;
