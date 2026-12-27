import { Pool, PoolClient } from 'pg';
export type Db = Pool | PoolClient;
export async function tx<T>(pool: Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally { c.release(); }
}
export const log = (db: Db, tenantId: string, userId: string | null, action: string, fileId: string | null, metadata: object = {}) =>
  db.query('insert into activity_logs (tenant_id,user_id,action,file_id,metadata) values ($1,$2,$3,$4,$5)',
    [tenantId, userId, action, fileId, metadata]);
