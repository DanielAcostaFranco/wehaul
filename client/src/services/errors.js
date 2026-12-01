// Sends browser crashes to the API (which forwards them to Sentry). No personal
// data: just the message, the stack and the page without its query string.
const API_URL = import.meta.env.VITE_API_BASE_URL || '/api';
let sent = 0;

export function reportClientError(error) {
  if (sent >= 5 || import.meta.env.DEV) return; // a crash loop should not flood reports
  sent += 1;
  const body = JSON.stringify({ message: String(error?.message || error).slice(0, 500), stack: String(error?.stack || '').slice(0, 4000), url: window.location.origin + window.location.pathname });
  fetch(`${API_URL}/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

export function watchForErrors() {
  window.addEventListener('error', (event) => reportClientError(event.error || event.message));
  window.addEventListener('unhandledrejection', (event) => reportClientError(event.reason));
}
