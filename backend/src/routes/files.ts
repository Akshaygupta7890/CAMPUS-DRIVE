import { Router, RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { Deps } from '../app';
import { systemConfig } from '../config/systemConfig';
import { canManage, fileFor, membership } from '../services/access';
import { log } from '../services/db';
import * as files from '../services/files';
import { AppError, h, ok } from '../utils/http';

const publicFile = ({ storage_path, role, ...f }: any) => ({ ...f, file_size: Number(f.file_size) });
const sorts = { name: 'lower(f.original_name)', size: 'f.file_size', date: 'f.created_at', updated: 'f.updated_at' };
const exts = Object.fromEntries(Object.entries(systemConfig.allowedTypes).map(([mime, e]) => [e[0] === 'jpg' ? 'jpg' : e[0], mime]));

export function fileRoutes(d: Deps, uploadLimit: RequestHandler) {
  const r = Router();
  // Memory only: nothing is written to the server's disk.
  const parse = multer({ storage: multer.memoryStorage(), limits: { fileSize: systemConfig.tenantQuotaBytes, files: 1, fields: 2 } }).single('file');
  let active = 0;
  const bounded: RequestHandler = (_req, res, next) => {
    if (active >= 8) return next(new AppError(503, 'BUSY', 'Server is busy with other uploads. Retry in a few seconds.'));
    active++; res.once('close', () => active--); next();
  };
  // Membership is checked BEFORE the body is read.
  const member: RequestHandler = (req, _res, next) => { membership(d.pool, req.headers['x-tenant-id'], req.user.id).then(() => next(), next); };

  r.post('/', uploadLimit, member, bounded, parse, h(async (req, res) => {
    if (!req.file) throw new AppError(400, 'NO_FILE', 'Attach a file in the "file" field.');
    const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    const out = await files.upload(d.pool, d.storage, req.headers['x-tenant-id'] as string, req.user.id, name, req.file.buffer);
    void files.sweep(d.pool, d.storage); // opportunistic retry: free tiers have no reliable cron
    ok(res, { file: publicFile(out.file), duplicateOf: out.duplicateOf }, 201);
  }));

  r.get('/', h(async (req, res) => {
    const q = z.object({
      tenantId: z.string(), search: z.string().max(100).optional(), type: z.enum(['pdf', 'png', 'jpg', 'docx']).optional(),
      sort: z.enum(['name', 'size', 'date', 'updated']).default('date'), order: z.enum(['asc', 'desc']).default('desc'),
      page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(req.query);
    await membership(d.pool, q.tenantId, req.user.id);
    const params: any[] = [q.tenantId];
    let where = 'f.tenant_id=$1 and f.deleted_at is null';
    if (q.search) { params.push(`%${q.search.replace(/[\\%_]/g, '\\$&')}%`); where += ` and f.original_name ilike $${params.length}`; }
    if (q.type) { params.push(exts[q.type]); where += ` and f.mime_type=$${params.length}`; }
    const total = (await d.pool.query(`select count(*)::int as n from files f where ${where}`, params)).rows[0].n;
    const { rows } = await d.pool.query(
      `select f.*, p.full_name as uploader_name from files f join profiles p on p.id=f.uploaded_by
       where ${where} order by ${sorts[q.sort]} ${q.order}, f.id limit ${q.limit} offset ${(q.page - 1) * q.limit}`, params);
    ok(res, { items: rows.map(publicFile), total, page: q.page, limit: q.limit });
  }));

  r.get('/:id', h(async (req, res) => ok(res, publicFile(await fileFor(d.pool, req.params.id, req.user.id)))));

  r.delete('/:id', h(async (req, res) => {
    const f = await fileFor(d.pool, req.params.id, req.user.id);
    canManage(f, req.user.id);
    await files.remove(d.pool, d.storage, f, req.user.id);
    ok(res, {});
  }));

  r.get('/:id/download', h(async (req, res) => {
    const f = await fileFor(d.pool, req.params.id, req.user.id);
    const preview = req.query.preview === '1' && f.mime_type !== Object.values(exts).find((m) => m.includes('wordprocessing'));
    const url = await d.storage.signedUrl(f.storage_path, systemConfig.signedUrlTtlSeconds, preview ? undefined : f.original_name);
    if (!preview) await log(d.pool, f.tenant_id, req.user.id, 'file.downloaded', f.id, { name: f.original_name });
    ok(res, { url, expiresIn: systemConfig.signedUrlTtlSeconds });
  }));

  r.get('/:id/versions', h(async (req, res) => {
    const f = await fileFor(d.pool, req.params.id, req.user.id);
    const { rows } = await d.pool.query(
      `select v.version_number, v.file_size::float8 as file_size, v.created_at, p.full_name as uploader_name
       from file_versions v join profiles p on p.id=v.uploaded_by where v.file_id=$1 order by v.version_number desc`, [f.id]);
    ok(res, { current: f.current_version, items: rows });
  }));

  r.post('/:id/restore', uploadLimit, h(async (req, res) => {
    const f = await fileFor(d.pool, req.params.id, req.user.id);
    canManage(f, req.user.id);
    const { version } = z.object({ version: z.number().int().positive() }).parse(req.body);
    ok(res, publicFile(await files.restore(d.pool, d.storage, f, req.user.id, version)));
  }));
  return r;
}
