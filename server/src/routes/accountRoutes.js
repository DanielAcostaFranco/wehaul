import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { changePassword, confirmEmailChange, deleteAccount, requestEmailChange, updateProfile } from '../services/accountService.js';
import { createToken } from '../middleware/auth.js';
import { addCard, listCards, removeCard, setDefaultCard } from '../services/paymentCards.js';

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
// Saved demo cards (simulated payments).
router.get('/cards', handle(async (request, response) => { response.json({ data: await listCards(request.user.sub) }); }));
router.post('/cards', handle(async (request, response) => { response.status(201).json({ data: await addCard(request.user.sub, request.body || {}) }); }));
router.post('/cards/:cardId/default', handle(async (request, response) => { response.json({ data: await setDefaultCard(request.user.sub, request.params.cardId) }); }));
router.delete('/cards/:cardId', handle(async (request, response) => { response.json({ data: await removeCard(request.user.sub, request.params.cardId) }); }));
router.post('/delete', handle(async (request, response) => { response.json({ data: await deleteAccount(request.user.sub, request.body || {}) }); }));

export default router;
