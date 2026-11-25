import { Router } from 'express';
import { authConfig, google, login, me, register } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.post('/register', register);
router.post('/login', login);
router.post('/google', google);
router.get('/config', authConfig);
router.get('/me', requireAuth, me);

export default router;
