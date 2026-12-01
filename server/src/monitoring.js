import * as Sentry from '@sentry/node';

// Error monitoring with Sentry (free plan). Off unless SENTRY_DSN is set, so
// local development and tests send nothing. Personal data is not sent.
let enabled = false;

export function initMonitoring(env = process.env) {
  if (enabled || !env.SENTRY_DSN) return enabled;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.RENDER === 'true' ? 'production' : 'development',
    release: env.RENDER_GIT_COMMIT || undefined,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend(event) {
      // Never forward request bodies or auth headers (passwords, tokens, codes).
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        if (event.request.headers) delete event.request.headers.authorization;
      }
      return event;
    },
  });
  enabled = true;
  return enabled;
}

export function captureError(error, context = {}) {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    for (const [key, value] of Object.entries(context)) scope.setTag(key, String(value).slice(0, 200));
    Sentry.captureException(error);
  });
}

export function captureClientError({ message, stack, url, userAgent }) {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    scope.setTag('source', 'browser');
    scope.setContext('browser', { url, userAgent });
    const error = new Error(message);
    if (stack) error.stack = stack;
    Sentry.captureException(error);
  });
}

export const monitoringEnabled = () => enabled;
