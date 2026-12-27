import { createHash, randomBytes } from 'crypto';
import { Router, RequestHandler } from 'express';
import type { Deps } from '../app';
import { systemConfig } from '../config/systemConfig';
import { fileFor, membership, uuid } from '../services/access';
import { log } from '../services/db';
import { AppError, h, ok } from '../utils/http';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function shareRoutes(d: Deps, guard: RequestHandler, publicLimit: RequestHandler, createLimit: RequestHandler) {
  const r = Router();

  r.post('/api/files/:id/share', guard, createLimit, h(async (req, res) => {
    const f = await fileFor(d.pool, req.params.id, req.user.id);
    const token = randomBytes(32).toString('base64url');
    const { rows: [link] } = await d.pool.query(
      `insert into share_links (file_id,tenant_id,token_hash,created_by,expires_at)
       values ($1,$2,$3,$4, now() + make_interval(secs => $5)) returning id, expires_at`,
      [f.id, f.tenant_id, sha256(token), req.user.id, systemConfig.shareLinkTtlSeconds]);
    await log(d.pool, f.tenant_id, req.user.id, 'share.created', f.id, { name: f.original_name });
    ok(res, { id: link.id, expiresAt: link.expires_at, url: `${d.publicApiUrl}/s/${token}`, pageUrl: `${d.frontendUrl.split(',')[0]}/share/${token}` }, 201);
  }));

  // Public. ?info=1 returns metadata; otherwise redirects to a very short-lived storage URL.
  r.get('/s/:token', publicLimit, h(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { rows: [l] } = await d.pool.query(
      `select s.file_id, s.tenant_id, s.expires_at, s.revoked_at, extract(epoch from s.expires_at - now())::float8 as ttl,
              f.original_name, f.storage_path, f.mime_type, f.file_size::float8 as file_size, f.deleted_at
       from share_links s join files f on f.id=s.file_id where s.token_hash=$1`, [sha256(req.params.token)]);
    if (!l) throw new AppError(404, 'LINK_NOT_FOUND', 'This share link does not exist.');
    if (l.revoked_at || l.deleted_at) throw new AppError(410, 'LINK_REVOKED', 'This share link has been revoked.');
    if (l.ttl <= 0) throw new AppError(410, 'LINK_EXPIRED', 'This share link has expired.');
    if (req.query.info === '1') return ok(res, { name: l.original_name, size: l.file_size, mimeType: l.mime_type, expiresAt: l.expires_at });
    // The storage URL never outlives the share link.
    const url = await d.storage.signedUrl(l.storage_path, Math.max(1, Math.floor(Math.min(l.ttl, systemConfig.signedUrlTtlSeconds))), l.original_name);
    await log(d.pool, l.tenant_id, null, 'file.downloaded', l.file_id, { name: l.original_name, via: 'share link' });
    res.redirect(302, url);
  }));

  r.get('/api/share-links', guard, h(async (req, res) => {
    await membership(d.pool, req.query.tenantId, req.user.id);
    const page = Math.max(1, Number(req.query.page) || 1);
    const { rows } = await d.pool.query(
      `select s.id, s.file_id, s.created_by, s.created_at, s.expires_at, s.revoked_at, f.original_name, p.full_name as created_by_name
       from share_links s join files f on f.id=s.file_id join profiles p on p.id=s.created_by
       where s.tenant_id=$1 order by s.created_at desc limit 20 offset $2`, [req.query.tenantId, (page - 1) * 20]);
    ok(res, { items: rows, page });
  }));

  r.delete('/api/share-links/:id', guard, h(async (req, res) => {
    const { rows: [l] } = await d.pool.query(
      `select s.*, m.role from share_links s join tenant_members m on m.tenant_id=s.tenant_id and m.user_id=$2 where s.id=$1`,
      [uuid.parse(req.params.id), req.user.id]);
    if (!l) throw new AppError(404, 'NOT_FOUND', 'Share link not found.');
    if (l.role !== 'owner' && l.created_by !== req.user.id) throw new AppError(403, 'FORBIDDEN', 'Only the creator or an owner can revoke this link.');
    const u = await d.pool.query('update share_links set revoked_at=now() where id=$1 and revoked_at is null', [l.id]);
    if (u.rowCount) await log(d.pool, l.tenant_id, req.user.id, 'share.revoked', l.file_id);
    ok(res, {});
  }));
  return r;
}
