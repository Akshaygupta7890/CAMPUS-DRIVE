import { randomBytes } from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../app';
import { systemConfig } from '../config/systemConfig';
import { membership, uuid } from '../services/access';
import { log, tx } from '../services/db';
import { usage } from '../services/files';
import { AppError, h, ok } from '../utils/http';
import { sha256 } from './share';

const name = z.string().trim().min(2).max(80);
const newCode = () => randomBytes(9).toString('base64url');

export function tenantRoutes(d: Deps) {
  const r = Router();
  const owner = async (tenantId: string, userId: string) => {
    if ((await membership(d.pool, tenantId, userId)) !== 'owner') throw new AppError(403, 'FORBIDDEN', 'Only the workspace owner can do that.');
  };
  const get = async (id: string, userId: string) => {
    const role = await membership(d.pool, id, userId);
    const { rows: [t] } = await d.pool.query('select id, name, slug, owner_id, invite_code, created_at from tenants where id=$1', [id]);
    if (role !== 'owner') delete t.invite_code;
    return { ...t, role };
  };

  r.post('/', h(async (req, res) => {
    const b = z.object({ name }).parse(req.body);
    const slug = `${b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace'}-${randomBytes(3).toString('hex')}`;
    const id = await tx(d.pool, async (c) => {
      const { rows: [t] } = await c.query('insert into tenants (name,slug,owner_id,invite_code,storage_quota) values ($1,$2,$3,$4,$5) returning id',
        [b.name, slug, req.user.id, newCode(), systemConfig.tenantQuotaBytes]);
      await c.query(`insert into tenant_members (tenant_id,user_id,role) values ($1,$2,'owner')`, [t.id, req.user.id]);
      await log(c, t.id, req.user.id, 'organization.created', null, { name: b.name });
      return t.id;
    });
    ok(res, await get(id, req.user.id), 201);
  }));

  r.get('/', h(async (req, res) => {
    const { rows } = await d.pool.query(
      'select t.id, t.name, t.slug, m.role from tenant_members m join tenants t on t.id=m.tenant_id where m.user_id=$1 order by m.joined_at', [req.user.id]);
    ok(res, rows);
  }));

  r.post('/join', h(async (req, res) => {
    const code = z.string().trim().min(6).max(100).parse(req.body?.code);
    const id = await tx(d.pool, async (c) => {
      let tenantId = (await c.query('select id from tenants where invite_code=$1', [code])).rows[0]?.id;
      let inviteId: string | undefined;
      if (!tenantId) {
        const { rows: [i] } = await c.query('select id, tenant_id from invitations where invite_token_hash=$1 and accepted_at is null and expires_at > now() for update', [sha256(code)]);
        if (!i) throw new AppError(404, 'INVALID_INVITE', 'This invitation is invalid, used or expired.');
        tenantId = i.tenant_id; inviteId = i.id;
      }
      const ins = await c.query(`insert into tenant_members (tenant_id,user_id,role) values ($1,$2,'member') on conflict (tenant_id,user_id) do nothing`, [tenantId, req.user.id]);
      if (ins.rowCount) {
        if (inviteId) await c.query('update invitations set accepted_at=now() where id=$1', [inviteId]);
        await log(c, tenantId, req.user.id, 'member.joined', null);
      }
      return tenantId;
    });
    ok(res, await get(id, req.user.id));
  }));

  r.get('/:id', h(async (req, res) => ok(res, await get(req.params.id, req.user.id))));

  r.patch('/:id', h(async (req, res) => {
    await owner(req.params.id, req.user.id);
    const b = z.object({ name: name.optional(), rotateInviteCode: z.boolean().optional() }).parse(req.body);
    await d.pool.query('update tenants set name=coalesce($2,name), invite_code=coalesce($3,invite_code), updated_at=now() where id=$1',
      [req.params.id, b.name ?? null, b.rotateInviteCode ? newCode() : null]);
    ok(res, await get(req.params.id, req.user.id));
  }));

  r.get('/:id/usage', h(async (req, res) => {
    await membership(d.pool, req.params.id, req.user.id);
    const { rows: byType } = await d.pool.query(
      `select v.mime_type, count(distinct v.file_id)::int as files, sum(v.file_size)::float8 as bytes from file_versions v where v.tenant_id=$1 group by 1 order by bytes desc`, [req.params.id]);
    ok(res, { ...(await usage(d.pool, req.params.id)), byType });
  }));

  r.get('/:id/members', h(async (req, res) => {
    await membership(d.pool, req.params.id, req.user.id);
    const { rows } = await d.pool.query(
      'select p.id as user_id, p.full_name, p.email, m.role, m.joined_at from tenant_members m join profiles p on p.id=m.user_id where m.tenant_id=$1 order by m.joined_at limit 200', [req.params.id]);
    ok(res, rows);
  }));

  r.delete('/:id/members/:userId', h(async (req, res) => {
    await owner(req.params.id, req.user.id);
    const del = await d.pool.query(`delete from tenant_members where tenant_id=$1 and user_id=$2 and role='member'`, [req.params.id, uuid.parse(req.params.userId)]);
    if (!del.rowCount) throw new AppError(404, 'NOT_FOUND', 'Member not found.');
    await d.pool.query('update share_links set revoked_at=now() where tenant_id=$1 and created_by=$2 and revoked_at is null', [req.params.id, req.params.userId]);
    // Rotate so a removed member cannot rejoin with the old code.
    await d.pool.query('update tenants set invite_code=$2 where id=$1', [req.params.id, newCode()]);
    await log(d.pool, req.params.id, req.user.id, 'member.removed', null);
    ok(res, {});
  }));

  r.post('/:id/invitations', h(async (req, res) => {
    await owner(req.params.id, req.user.id);
    const token = randomBytes(24).toString('base64url');
    const { rows: [i] } = await d.pool.query(
      'insert into invitations (tenant_id,invited_by,invite_token_hash,expires_at) values ($1,$2,$3, now() + make_interval(secs => $4)) returning expires_at',
      [req.params.id, req.user.id, sha256(token), systemConfig.inviteTtlSeconds]);
    ok(res, { code: token, url: `${d.frontendUrl.split(',')[0]}/app?invite=${token}`, expiresAt: i.expires_at }, 201);
  }));

  r.get('/:id/activity', h(async (req, res) => {
    await membership(d.pool, req.params.id, req.user.id);
    const q = z.object({ action: z.string().max(40).optional(), search: z.string().max(100).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).parse(req.query);
    const params: any[] = [req.params.id];
    let where = 'a.tenant_id=$1';
    if (q.action) { params.push(q.action); where += ` and a.action=$${params.length}`; }
    if (q.search) { params.push(`%${q.search.replace(/[\\%_]/g, '\\$&')}%`); where += ` and (p.full_name ilike $${params.length} or a.metadata->>'name' ilike $${params.length})`; }
    const from = `from activity_logs a left join profiles p on p.id=a.user_id where ${where}`;
    const total = (await d.pool.query(`select count(*)::int as n ${from}`, params)).rows[0].n;
    const { rows } = await d.pool.query(
      `select a.id, a.action, a.file_id, a.metadata, a.created_at, coalesce(p.full_name,'Public visitor') as user_name ${from} order by a.created_at desc limit ${q.limit} offset ${(q.page - 1) * q.limit}`, params);
    ok(res, { items: rows, total, page: q.page, limit: q.limit });
  }));
  return r;
}
