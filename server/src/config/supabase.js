import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

// Development uses the local Supabase (npm run db:start). A laptop must never
// write to the production database by accident, so a remote database is only
// allowed on the hosting platform (Render sets RENDER=true) or when someone
// opts in on purpose with ALLOW_REMOTE_DB=true.
export function isLocalDatabase(databaseUrl) {
  return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\]|host\.docker\.internal)(:\d+)?(\/|$)/i.test(String(databaseUrl || ''));
}

export function assertSafeDatabase(databaseUrl, env = process.env) {
  if (!databaseUrl || isLocalDatabase(databaseUrl)) return;
  if (env.RENDER === 'true' || env.NODE_ENV === 'production' || env.ALLOW_REMOTE_DB === 'true') return;
  throw new Error(
    'SUPABASE_URL points at a remote (production) database from a development machine. '
    + 'Use the local database (npm run db:start, then the local URL in server/.env), '
    + 'or set ALLOW_REMOTE_DB=true for a one-off on purpose.',
  );
}

assertSafeDatabase(url);

// The API can start without credentials so the health route still works.
const supabase = url && key ? createClient(url, key) : null;

export default supabase;
