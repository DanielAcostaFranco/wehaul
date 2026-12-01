import { captureError } from '../monitoring.js';

export function errorHandler(error, request, response, _next) {
  if (response.headersSent) return;
  if (error.type === 'entity.parse.failed') return response.status(400).json({ error: 'The request body is not valid JSON.' });
  if (error.type === 'entity.too.large') return response.status(413).json({ error: 'The request is too large.' });
  // Raised by the database trigger when a status change is not allowed.
  if (typeof error.message === 'string' && error.message.startsWith('Invalid trip status transition')) {
    return response.status(409).json({ error: 'This trip change is not allowed right now. If it should be, run database/realtime-trip-lifecycle.sql in Supabase.', code: 'INVALID_TRANSITION' });
  }
  const status = error.statusCode || (error.code === '23505' ? 409 : 500);
  const expose = status < 500 || error.expose === true;
  if (status >= 500 && !error.expose) { console.error(error); captureError(error, { route: `${request.method} ${request.baseUrl}${request.route?.path || ''}` }); }
  return response.status(status).json({ error: expose ? error.message : 'Something went wrong on our side. Please try again.', ...(error.code && typeof error.code === 'string' && expose ? { code: error.code } : {}), ...(error.data && expose ? { data: error.data } : {}) });
}
