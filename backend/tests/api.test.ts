import { readFileSync } from 'fs';
import { randomUUID } from 'crypto';
import { join } from 'path';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { Auth, AuthUser, Storage } from '../src/services/providers';
import { AppError } from '../src/utils/http';

// Real PostgreSQL + real migration. Supabase Auth and Storage are replaced by in-memory fakes.
const admin = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/postgres';
const dbName = 'campusdrive_test';
let pool: Pool;
const objects = new Map<string, Buffer>();
const storage: Storage = {
  async put(p, d) { objects.set(p, d); },
  async copy(a, b) { objects.set(b, objects.get(a)!); },
  async remove(paths) { paths.forEach((p) => objects.delete(p)); },
  async signedUrl(p, s) { return `https://storage.test/${p}?ttl=${s}`; },
};
const users = new Map<string, AuthUser & { password: string }>();
const session = (id: string) => ({ accessToken: id, refreshToken: id, expiresAt: 0 });
const auth: Auth = {
  async signup(email, password, fullName) {
    const id = randomUUID(); users.set(id, { id, email, fullName, password });
    await pool.query('insert into auth.users values ($1)', [id]);
    return { user: { id, email, fullName }, session: session(id) };
  },
  async login(email, password) {
    const u = [...users.values()].find((x) => x.email === email && x.password === password);
    if (!u) throw new AppError(401, 'AUTH_FAILED', 'Incorrect email or password.');
    return { user: u, session: session(u.id) };
  },
  async refresh(t) { return { user: users.get(t)!, session: session(t) }; },
  async logout() {}, async verify(t) { return users.get(t) ?? null; },
  async forgotPassword() {}, async resetPassword() {},
};

let api: ReturnType<typeof request>;
const pdf = (size = 100, fill = 'a') => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(size - 9, fill)]);
type U = { token: string; tenant: string };
const as = (u: { token: string }) => ({ Authorization: `Bearer ${u.token}` });
async function newUser(name: string) {
  const r = await api.post('/api/auth/signup').send({ email: `${name}-${randomUUID()}@t.in`, password: 'password123', fullName: name });
  return { token: r.body.data.session.accessToken as string };
}
async function owner(name: string): Promise<U> {
  const u = await newUser(name);
  const t = await api.post('/api/tenants').set(as(u)).send({ name: `${name} club` });
  return { ...u, tenant: t.body.data.id };
}
const up = (u: U, name: string, data: Buffer, tenant = u.tenant) =>
  api.post('/api/files').set(as(u)).set('x-tenant-id', tenant).attach('file', data, name);

beforeAll(async () => {
  const root = new Pool({ connectionString: admin });
  await root.query(`drop database if exists ${dbName} with (force)`);
  await root.query(`create database ${dbName}`);
  await root.end();
  const url = new URL(admin); url.pathname = `/${dbName}`;
  pool = new Pool({ connectionString: url.toString() });
  for (const f of ['local/stub.sql', 'migrations/0001_init.sql'])
    await pool.query(readFileSync(join(__dirname, '../../supabase', f), 'utf8'));
  api = request(createApp({ pool, storage, auth, frontendUrl: 'http://web.test', publicApiUrl: 'http://api.test', rateLimits: false }));
});
afterAll(async () => { await pool.end(); });

describe('platform and auth', () => {
  it('health reports database', async () => {
    const r = await api.get('/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'ok', service: 'campusdrive-api', database: 'connected' });
  });
  it('rejects anonymous and bad credentials; validates signup', async () => {
    expect((await api.get('/api/tenants')).status).toBe(401);
    expect((await api.post('/api/auth/login').send({ email: 'x@y.in', password: 'nope' })).status).toBe(401);
    expect((await api.post('/api/auth/signup').send({ email: 'bad', password: '1', fullName: '' })).status).toBe(400);
  });
});

describe('files, quota and versions', () => {
  it('uploads, lists, searches and downloads', async () => {
    const a = await owner('alpha');
    const r = await up(a, 'Minutes.pdf', pdf());
    expect(r.status).toBe(201);
    expect(r.body.data.file.storage_path).toBeUndefined();
    const list = await api.get(`/api/files?tenantId=${a.tenant}&search=minu&type=pdf&sort=name&order=asc`).set(as(a));
    expect(list.body.data.total).toBe(1);
    const dl = await api.get(`/api/files/${r.body.data.file.id}/download`).set(as(a));
    expect(dl.body.data.url).toContain('https://storage.test/');
  });
  it('rejects unsupported and disguised files', async () => {
    const a = await owner('types');
    for (const [n, d] of [['a.txt', Buffer.from('hi')], ['fake.pdf', Buffer.from('MZ not a pdf')], ['real.png', pdf()], ['z.docx', Buffer.from('PK\x03\x04junkjunkjunkjunkjunk')]] as const)
      expect((await up(a, n, d)).status, n).toBe(415);
  });
  it('enforces the 15 MB quota, including simultaneous uploads', async () => {
    const a = await owner('quota');
    const big = 6 * 1024 * 1024;
    const rs = await Promise.all(['1.pdf', '2.pdf', '3.pdf', '4.pdf'].map((n) => up(a, n, pdf(big))));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 201, 413, 413]);
    const u = await api.get(`/api/tenants/${a.tenant}/usage`).set(as(a));
    expect(u.body.data).toMatchObject({ used: 2 * big, quota: 15 * 1024 * 1024, files: 2, versions: 2 });
    const stored = [...objects.keys()].filter((k) => k.startsWith(a.tenant));
    expect(stored).toHaveLength(2);
  });
  it('keeps 3 versions, restores, and frees space on delete', async () => {
    const a = await owner('versions');
    let id = '';
    for (const c of ['a', 'b', 'c', 'd']) id = (await up(a, 'plan.pdf', pdf(100, c))).body.data.file.id;
    let v = await api.get(`/api/files/${id}/versions`).set(as(a));
    expect(v.body.data.items.map((x: any) => x.version_number)).toEqual([4, 3, 2]);
    const mine = () => [...objects.keys()].filter((k) => k.startsWith(a.tenant));
    expect(mine()).toHaveLength(3);
    const r = await api.post(`/api/files/${id}/restore`).set(as(a)).send({ version: 2 });
    expect(r.body.data.current_version).toBe(5);
    expect(objects.get((await pool.query('select storage_path from files where id=$1', [id])).rows[0].storage_path)!.toString().endsWith('b')).toBe(true);
    v = await api.get(`/api/files/${id}/versions`).set(as(a));
    expect(v.body.data.items.map((x: any) => x.version_number)).toEqual([5, 4, 3]);
    expect((await api.delete(`/api/files/${id}`).set(as(a))).status).toBe(200);
    expect(mine()).toHaveLength(0);
    expect((await api.get(`/api/tenants/${a.tenant}/usage`).set(as(a))).body.data.used).toBe(0);
    expect((await api.get(`/api/files/${id}`).set(as(a))).status).toBe(404);
  });
});

describe('sharing', () => {
  it('creates a 10 minute hashed link, then expires and revokes it', async () => {
    const a = await owner('share');
    const id = (await up(a, 'x.pdf', pdf())).body.data.file.id;
    const s = (await api.post(`/api/files/${id}/share`).set(as(a))).body.data;
    const ttl = new Date(s.expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(590_000); expect(ttl).toBeLessThanOrEqual(601_000);
    const path = new URL(s.url).pathname, token = path.split('/').pop()!;
    expect((await pool.query('select * from share_links where token_hash=$1', [token])).rowCount).toBe(0);
    expect((await api.get(path)).status).toBe(302);
    expect((await api.get(`${path}?info=1`)).body.data.name).toBe('x.pdf');
    await pool.query(`update share_links set expires_at = now() - interval '1 second' where id=$1`, [s.id]);
    const gone = await api.get(path);
    expect(gone.status).toBe(410); expect(gone.body.error.code).toBe('LINK_EXPIRED');
    const s2 = (await api.post(`/api/files/${id}/share`).set(as(a))).body.data;
    expect((await api.delete(`/api/share-links/${s2.id}`).set(as(a))).status).toBe(200);
    expect((await api.get(new URL(s2.url).pathname)).status).toBe(410);
    expect((await api.get('/s/unknown')).status).toBe(404);
  });
});

describe('tenant isolation and roles', () => {
  it('blocks every cross-tenant route', async () => {
    const a = await owner('iso-a'), b = await owner('iso-b');
    const id = (await up(a, 'secret.pdf', pdf())).body.data.file.id;
    const link = (await api.post(`/api/files/${id}/share`).set(as(a))).body.data;
    const calls = [
      api.get(`/api/files/${id}`), api.get(`/api/files/${id}/download`), api.get(`/api/files/${id}/versions`), api.delete(`/api/files/${id}`),
      api.post(`/api/files/${id}/restore`).send({ version: 1 }), api.post(`/api/files/${id}/share`), api.delete(`/api/share-links/${link.id}`),
      api.get(`/api/files?tenantId=${a.tenant}`), api.get(`/api/share-links?tenantId=${a.tenant}`), api.get(`/api/tenants/${a.tenant}`),
      api.get(`/api/tenants/${a.tenant}/usage`), api.get(`/api/tenants/${a.tenant}/members`), api.get(`/api/tenants/${a.tenant}/activity`),
      api.post(`/api/tenants/${a.tenant}/invitations`), api.patch(`/api/tenants/${a.tenant}`).send({ name: 'hacked' }),
    ];
    for (const c of calls) { const r = await c.set(as(b)); expect(r.status, r.req.path).toBe(404); }
    expect((await up(b, 'evil.pdf', pdf(), a.tenant)).status).toBe(404);
  });
  it('joins by code or one-time invite; members cannot manage; activity is logged', async () => {
    const a = await owner('roles'), m = await newUser('member'), n = await newUser('second');
    const inv = (await api.post(`/api/tenants/${a.tenant}/invitations`).set(as(a))).body.data;
    expect((await api.post('/api/tenants/join').set(as(m)).send({ code: inv.code })).body.data.role).toBe('member');
    expect((await api.post('/api/tenants/join').set(as(n)).send({ code: inv.code })).status).toBe(404);
    const id = (await up(a, 'own.pdf', pdf())).body.data.file.id;
    expect((await api.get(`/api/files/${id}`).set(as(m))).status).toBe(200);
    expect((await api.delete(`/api/files/${id}`).set(as(m))).status).toBe(403);
    expect((await api.post(`/api/tenants/${a.tenant}/invitations`).set(as(m))).status).toBe(403);
    expect((await api.get(`/api/tenants/${a.tenant}`).set(as(m))).body.data.invite_code).toBeUndefined();
    const actions = (await api.get(`/api/tenants/${a.tenant}/activity`).set(as(a))).body.data.items.map((x: any) => x.action);
    expect(actions).toEqual(expect.arrayContaining(['organization.created', 'member.joined', 'file.uploaded']));
  });
  it('row level security hides other tenants from direct database reads', async () => {
    const a = await owner('rls-a'), b = await owner('rls-b');
    await up(a, 'r.pdf', pdf());
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [b.token]);
      await c.query('set local role authenticated');
      expect((await c.query('select id from files where tenant_id=$1', [a.tenant])).rowCount).toBe(0);
      expect((await c.query('select id from tenants')).rows.map((r) => r.id)).toEqual([b.tenant]);
      await expect(c.query(`delete from files`)).rejects.toThrow(/permission denied/);
    } finally { await c.query('rollback'); c.release(); }
  });
});
