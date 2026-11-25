import { Router } from 'express';
import { authConfig, checkPhone, google, login, me, register, startPhone } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.post('/register', register);
router.post('/login', login);
router.post('/google', google);
router.get('/config', authConfig);
router.get('/me', requireAuth, me);
router.post('/phone/start', requireAuth, startPhone);
router.post('/phone/check', requireAuth, checkPhone);

export default router;
