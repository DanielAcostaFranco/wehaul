import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { pushConfigured, removeSubscription, saveSubscription } from '../services/notifications.js';

const router = Router();

// GET /api/push/config -> the public VAPID key the browser needs to subscribe
router.get('/config', (_request, response) => {
  response.json({ data: { enabled: pushConfigured(), public_key: pushConfigured() ? process.env.VAPID_PUBLIC_KEY : null } });
});

router.post('/subscribe', requireAuth, async (request, response, next) => {
  try {
    await saveSubscription(request.user.sub, request.body?.subscription, request.headers['user-agent']);
    response.status(201).json({ data: { subscribed: true } });
  } catch (error) { next(error); }
});

router.post('/unsubscribe', requireAuth, async (request, response, next) => {
  try {
    await removeSubscription(request.user.sub, request.body?.endpoint);
    response.json({ data: { subscribed: false } });
  } catch (error) { next(error); }
});

export default router;
