import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

// The API can start without credentials so the health route still works.
const supabase = url && key ? createClient(url, key) : null;

export default supabase;
