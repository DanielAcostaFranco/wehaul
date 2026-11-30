import { Router } from 'express';
import { authConfig, checkPhone, confirmEmail, finishPasswordReset, forgotPassword, google, login, me, register, resendVerification, startPhone } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.post('/register', register);
router.post('/login', login);
router.post('/google', google);
router.get('/config', authConfig);
router.get('/me', requireAuth, me);
router.post('/phone/start', requireAuth, startPhone);
router.post('/phone/check', requireAuth, checkPhone);
router.post('/password/forgot', forgotPassword);
router.post('/password/reset', finishPasswordReset);
router.post('/email/send', requireAuth, resendVerification);
router.post('/email/verify', confirmEmail);

export default router;
