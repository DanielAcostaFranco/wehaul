// Exports every WeHaul table to JSON files (a simple, restorable backup).
// Runs weekly in GitHub Actions (.github/workflows/backup.yml) against
// production, or by hand: ALLOW_REMOTE_DB=true node scripts/backup.mjs <folder>
// Photos in Storage are not included.
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { default: supabase } = await import('../src/config/supabase.js');
if (!supabase) { console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.'); process.exit(1); }

const TABLES = ['users', 'driver_profiles', 'vehicles', 'trips', 'trip_status_history', 'ratings', 'push_subscriptions', 'phone_verifications', 'auth_tokens'];
const PAGE = 1000;
const folder = process.argv[2] || `backup-${new Date().toISOString().slice(0, 10)}`;
mkdirSync(folder, { recursive: true });

const summary = {};
for (const table of TABLES) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select('*').range(from, from + PAGE - 1);
    if (error) {
      if (['42P01', 'PGRST205'].includes(error.code)) break; // table not in this database yet
      console.error(`${table}: ${error.message}`);
      process.exit(1);
    }
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  writeFileSync(join(folder, `${table}.json`), JSON.stringify(rows));
  summary[table] = rows.length;
}
writeFileSync(join(folder, 'summary.json'), JSON.stringify({ created_at: new Date().toISOString(), rows: summary }, null, 2));
console.log(`Backup written to ${folder}:`, summary);
