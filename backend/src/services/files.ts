import { createHash, randomUUID } from 'crypto';
import { Pool, PoolClient } from 'pg';
import { systemConfig } from '../config/systemConfig';
import { AppError } from '../utils/http';
import { validateFile } from '../utils/fileType';
import { log, tx } from './db';
import { Storage } from './providers';

export async function usage(db: Pool | PoolClient, tenantId: string) {
  const { rows: [r] } = await db.query(
    `select t.storage_quota::float8 as quota,
       coalesce((select sum(file_size) from file_versions where tenant_id=t.id),0)::float8 as used,
       (select count(*) from files where tenant_id=t.id and deleted_at is null)::int as files,
       (select count(*) from file_versions where tenant_id=t.id)::int as versions
     from tenants t where t.id=$1`, [tenantId]);
  return { ...r, remaining: Math.max(0, r.quota - r.used), percent: Math.round((r.used / r.quota) * 10000) / 100 };
}

/** Removes queued objects. A row stays queued until storage confirms removal. */
export async function sweep(pool: Pool, storage: Storage, only?: string[]) {
  try {
    const { rows } = await pool.query(
      only ? 'select storage_path from storage_cleanup where storage_path = any($1)'
           : 'select storage_path from storage_cleanup where not_before <= now() limit 100', only ? [only] : []);
    const paths = rows.map((r) => r.storage_path);
    if (!paths.length) return;
    await storage.remove(paths);
    await pool.query('delete from storage_cleanup where storage_path = any($1)', [paths]);
  } catch (e) { console.error('cleanup deferred:', (e as Error).message); }
}

interface NewVersion { tenantId: string; userId: string; name: string; mime: string; size: number; sha256: string; restoreFileId?: string; action: string; meta?: object }

/**
 * Writes one object, then commits its metadata. The tenant row lock serialises the quota check, so
 * concurrent uploads cannot overshoot, and no lock is held during network transfer.
 * The path is queued for cleanup BEFORE writing; the queue row is removed only on commit,
 * so a crash or failure at any point never leaves an untracked object.
 */
async function addVersion(pool: Pool, storage: Storage, v: NewVersion, write: (path: string) => Promise<void>) {
  const path = `${v.tenantId}/${randomUUID()}`;
  await pool.query(`insert into storage_cleanup values ($1, now() + interval '15 minutes')`, [path]);
  try {
    await write(path);
    const out = await tx(pool, async (c) => {
      const { rows: [t] } = await c.query('select storage_quota::float8 as quota from tenants where id=$1 for update', [v.tenantId]);
      let { rows: [file] } = v.restoreFileId
        ? await c.query('select * from files where id=$1 and tenant_id=$2 and deleted_at is null', [v.restoreFileId, v.tenantId])
        : await c.query('select * from files where tenant_id=$1 and lower(original_name)=lower($2) and deleted_at is null', [v.tenantId, v.name]);
      if (v.restoreFileId && !file) throw new AppError(404, 'NOT_FOUND', 'File not found.');
      const old = file ? (await c.query('select id, storage_path, file_size::float8 as size from file_versions where file_id=$1 order by version_number desc', [file.id])).rows : [];
      const pruned = old.slice(systemConfig.versionsRetained - 1);
      const { rows: [u] } = await c.query('select coalesce(sum(file_size),0)::float8 as used from file_versions where tenant_id=$1', [v.tenantId]);
      const projected = u.used + v.size - pruned.reduce((s, p) => s + p.size, 0);
      if (projected > t.quota)
        throw new AppError(413, 'QUOTA_EXCEEDED', `Not enough storage. ${((t.quota - u.used) / 1048576).toFixed(2)} MB free, this file is ${(v.size / 1048576).toFixed(2)} MB.`);
      const number = file ? file.current_version + 1 : 1;
      file = (file
        ? await c.query('update files set current_version=$2, file_size=$3, storage_path=$4, mime_type=$5, updated_at=now() where id=$1 returning *', [file.id, number, v.size, path, v.mime])
        : await c.query('insert into files (tenant_id,uploaded_by,original_name,mime_type,file_size,storage_path) values ($1,$2,$3,$4,$5,$6) returning *', [v.tenantId, v.userId, v.name, v.mime, v.size, path])).rows[0];
      await c.query('insert into file_versions (file_id,tenant_id,version_number,storage_path,file_size,mime_type,sha256,uploaded_by) values ($1,$2,$3,$4,$5,$6,$7,$8)',
        [file.id, v.tenantId, number, path, v.size, v.mime, v.sha256, v.userId]);
      if (pruned.length) {
        await c.query('delete from file_versions where id = any($1)', [pruned.map((p) => p.id)]);
        await c.query('insert into storage_cleanup (storage_path) select unnest($1::text[]) on conflict do nothing', [pruned.map((p) => p.storage_path)]);
      }
      await c.query('delete from storage_cleanup where storage_path=$1', [path]);
      await log(c, v.tenantId, v.userId, v.action, file.id, { name: file.original_name, version: number, size: v.size, ...v.meta });
      return { file, prunedPaths: pruned.map((p) => p.storage_path) };
    });
    await sweep(pool, storage, out.prunedPaths);
    return out.file;
  } catch (e) {
    await pool.query('update storage_cleanup set not_before=now() where storage_path=$1', [path]).catch(() => {});
    await sweep(pool, storage, [path]);
    throw e;
  }
}

export async function upload(pool: Pool, storage: Storage, tenantId: string, userId: string, rawName: string, data: Buffer) {
  const { name, mime } = validateFile(rawName, data);
  const sha256 = createHash('sha256').update(data).digest('hex');
  const u = await usage(pool, tenantId);
  if (data.length > u.quota) throw new AppError(413, 'QUOTA_EXCEEDED', 'This file is larger than the whole workspace quota.');
  const { rows: dup } = await pool.query(
    `select distinct f.original_name from file_versions v join files f on f.id=v.file_id where v.tenant_id=$1 and v.sha256=$2 limit 3`, [tenantId, sha256]);
  const file = await addVersion(pool, storage, { tenantId, userId, name, mime, size: data.length, sha256, action: 'file.uploaded' },
    (p) => storage.put(p, data, mime));
  return { file, duplicateOf: dup.map((d) => d.original_name) };
}

export async function restore(pool: Pool, storage: Storage, file: any, userId: string, versionNumber: number) {
  const { rows: [v] } = await pool.query('select *, file_size::float8 as size from file_versions where file_id=$1 and version_number=$2', [file.id, versionNumber]);
  if (!v) throw new AppError(404, 'VERSION_NOT_FOUND', 'That version no longer exists.');
  if (versionNumber === file.current_version) throw new AppError(409, 'ALREADY_CURRENT', 'That is already the current version.');
  return addVersion(pool, storage,
    { tenantId: file.tenant_id, userId, name: file.original_name, mime: v.mime_type, size: v.size, sha256: v.sha256, restoreFileId: file.id, action: 'file.restored', meta: { restoredFrom: versionNumber } },
    (p) => storage.copy(v.storage_path, p));
}

export async function remove(pool: Pool, storage: Storage, file: any, userId: string) {
  const paths = await tx(pool, async (c) => {
    await c.query('select id from tenants where id=$1 for update', [file.tenant_id]);
    const r = await c.query('update files set deleted_at=now(), updated_at=now() where id=$1 and deleted_at is null', [file.id]);
    if (!r.rowCount) throw new AppError(404, 'NOT_FOUND', 'File not found.');
    const { rows } = await c.query('delete from file_versions where file_id=$1 returning storage_path', [file.id]);
    const p = rows.map((x) => x.storage_path);
    await c.query('insert into storage_cleanup (storage_path) select unnest($1::text[]) on conflict do nothing', [p]);
    await c.query('update share_links set revoked_at=now() where file_id=$1 and revoked_at is null', [file.id]);
    await log(c, file.tenant_id, userId, 'file.deleted', file.id, { name: file.original_name });
    return p;
  });
  await sweep(pool, storage, paths);
}
