import 'dotenv/config';
import { captureError, initMonitoring } from './monitoring.js';

initMonitoring();
const { default: app } = await import('./app.js');
import supabase from './config/supabase.js';
import { expireStaleRequests, REQUEST_TIMEOUT_MINUTES } from './services/tripService.js';
import { publishTripChange } from './services/realtime.js';

const port = process.env.PORT || 5001;
// Localhost only during development; hosting platforms set HOST=0.0.0.0.
const host = process.env.HOST || '127.0.0.1';

const server = app.listen(port, host, () => {
  console.log(`WeHaul API running on ${host}:${port}`);
});

// Close requests that no driver accepted in time and tell everyone involved.
async function sweepExpiredRequests() {
  try {
    for (const trip of await expireStaleRequests()) publishTripChange(trip, { reason: 'expired' });
  } catch (error) {
    console.warn(`Request expiry check failed: ${error.message}`);
  }
}
const expiryTimer = supabase ? setInterval(sweepExpiredRequests, 60000) : null;
if (supabase) {
  sweepExpiredRequests();
  console.log(`Open requests expire after ${REQUEST_TIMEOUT_MINUTES} minutes without a driver.`);
}

server.on('error', (error) => {
  console.error(`Unable to start the API on port ${port}: ${error.message}`);
  process.exitCode = 1;
});

// Ctrl+C locally, SIGTERM when the host redeploys or restarts the service.
function shutdown(signal) {
  console.log(`${signal} received, stopping the API.`);
  if (expiryTimer) clearInterval(expiryTimer);
  server.closeAllConnections?.(); // live-update streams would otherwise keep it open
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('unhandledRejection', (reason) => { console.error('Unhandled rejection:', reason); captureError(reason instanceof Error ? reason : new Error(String(reason)), { kind: 'unhandledRejection' }); });
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
