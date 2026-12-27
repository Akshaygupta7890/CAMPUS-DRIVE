// LOCAL TESTING ONLY: real API + real PostgreSQL, fake Auth and Storage. Never deployed.
import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import express from 'express';
import { Pool } from 'pg';
import { createApp } from '../src/app';

(async () => {
  const root = new Pool({ connectionString: 'postgres://postgres:postgres@127.0.0.1:5432/postgres' });
  await root.query('drop database if exists cd_dev with (force)'); await root.query('create database cd_dev'); await root.end();
  const pool = new Pool({ connectionString: 'postgres://postgres:postgres@127.0.0.1:5432/cd_dev' });
  for (const f of ['local/stub.sql', 'migrations/0001_init.sql']) await pool.query(readFileSync(join(__dirname, '../../supabase', f), 'utf8'));
  const users = new Map<string, any>(); const objects = new Map<string, { d: Buffer; m: string }>();
  const s = (id: string) => ({ accessToken: id, refreshToken: id, expiresAt: 0 });
  const app = createApp({ pool, frontendUrl: 'http://localhost:5173', publicApiUrl: 'http://localhost:4000', rateLimits: process.env.NO_LIMITS !== '1',
    auth: {
      async signup(email, password, fullName) { const id = randomUUID(); users.set(id, { id, email, password, fullName }); await pool.query('insert into auth.users values ($1)', [id]); return { user: users.get(id), session: s(id) }; },
      async login(email, password) { const u = [...users.values()].find((x) => x.email === email && x.password === password); return { user: u, session: s(u.id) }; },
      async refresh(t) { return { user: users.get(t), session: s(t) }; }, async logout() {}, async verify(t) { return users.get(t) ?? null; }, async forgotPassword() {}, async resetPassword() {},
    },
    storage: {
      async put(p, d, m) { objects.set(p, { d, m }); }, async copy(a, b) { objects.set(b, objects.get(a)!); }, async remove(ps) { ps.forEach((p) => objects.delete(p)); },
      async signedUrl(p) { return `http://localhost:4001/${p}`; },
    } });
  app.listen(4000);
  const files = express(); files.get('/:a/:b', (q, r) => { const o = objects.get(`${q.params.a}/${q.params.b}`)!; r.type(o.m).send(o.d); }); files.listen(4001);
  console.log('dev servers ready');
})();
