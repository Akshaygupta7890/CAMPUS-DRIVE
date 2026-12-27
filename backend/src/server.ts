import 'dotenv/config';
import { Pool } from 'pg';
import { createApp } from './app';
import { sweep } from './services/files';
import { supabaseProviders } from './services/providers';

const need = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`Missing environment variable ${k}`); return v; };
const ca = process.env.DATABASE_CA_CERT;
const url = need('DATABASE_URL');
const local = /@(localhost|127\.0\.0\.1)/.test(url);
if (!local && !ca) console.warn('DATABASE_CA_CERT not set: database traffic is encrypted but the server certificate is NOT verified.');
const pool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 10), connectionTimeoutMillis: 8000,
  ssl: local ? false : ca ? { ca: ca.replace(/\\n/g, '\n') } : { rejectUnauthorized: false } });
pool.on('error', (e) => console.error('pool:', e.message));
const { storage, auth } = supabaseProviders(need('SUPABASE_URL'), need('SUPABASE_ANON_KEY'), need('SUPABASE_SERVICE_ROLE_KEY'));
const port = Number(process.env.PORT ?? 4000);
const app = createApp({ pool, storage, auth, frontendUrl: need('FRONTEND_URL').replace(/\/+$/, ''),
  publicApiUrl: (process.env.PUBLIC_API_URL ?? process.env.RENDER_EXTERNAL_URL ?? `http://localhost:${port}`).replace(/\/+$/, '') });
app.listen(port, () => console.log(`campusdrive-api on ${port}`));
void sweep(pool, storage);
setInterval(() => void sweep(pool, storage), 10 * 60_000).unref();
