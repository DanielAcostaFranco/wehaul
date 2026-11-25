export function errorHandler(error, _request, response, _next) {
  if (response.headersSent) return;
  if (error.type === 'entity.parse.failed') return response.status(400).json({ error: 'The request body is not valid JSON.' });
  // Raised by the database trigger when a status change is not allowed.
  if (typeof error.message === 'string' && error.message.startsWith('Invalid trip status transition')) {
    return response.status(409).json({ error: 'This trip change is not allowed right now. If it should be, run database/realtime-trip-lifecycle.sql in Supabase.', code: 'INVALID_TRANSITION' });
  }
  const status = error.statusCode || (error.code === '23505' ? 409 : 500);
  if (status >= 500) console.error(error);
  return response.status(status).json({ error: status >= 500 ? 'Something went wrong on our side. Please try again.' : error.message, ...(error.code && typeof error.code === 'string' && status < 500 ? { code: error.code } : {}), ...(error.data && status < 500 ? { data: error.data } : {}) });
}
