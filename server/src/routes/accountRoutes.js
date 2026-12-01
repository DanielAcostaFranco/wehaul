import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { changePassword, confirmEmailChange, deleteAccount, requestEmailChange, updateProfile } from '../services/accountService.js';
import { createToken } from '../middleware/auth.js';

const router = Router();
const handle = (fn) => async (request, response, next) => { try { await fn(request, response); } catch (error) { next(error); } };

// POST /api/account/email/confirm { token } is public: it is opened from the email.
router.post('/email/confirm', handle(async (request, response) => {
  const user = await confirmEmailChange(request.body?.token);
  response.json({ user, token: createToken(user) });
}));

router.use(requireAuth);
router.patch('/', handle(async (request, response) => { response.json({ user: await updateProfile(request.user.sub, request.body || {}) }); }));
router.post('/password', handle(async (request, response) => { response.json({ data: await changePassword(request.user.sub, request.body || {}) }); }));
router.post('/email', handle(async (request, response) => { response.json({ data: await requestEmailChange(request.user.sub, request.body || {}) }); }));
router.post('/delete', handle(async (request, response) => { response.json({ data: await deleteAccount(request.user.sub, request.body || {}) }); }));

export default router;
