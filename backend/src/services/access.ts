import { Pool } from 'pg';
import { z } from 'zod';
import { AppError } from '../utils/http';
export const uuid = z.string().uuid();

/** Non-members get 404, so tenant and file IDs cannot be probed. */
export async function membership(pool: Pool, tenantId: unknown, userId: string): Promise<'owner' | 'member'> {
  const id = uuid.parse(tenantId);
  const { rows: [m] } = await pool.query('select role from tenant_members where tenant_id=$1 and user_id=$2', [id, userId]);
  if (!m) throw new AppError(404, 'NOT_FOUND', 'Workspace not found.');
  return m.role;
}
export async function fileFor(pool: Pool, fileId: unknown, userId: string) {
  const { rows: [f] } = await pool.query(
    `select f.*, f.file_size::float8 as file_size, p.full_name as uploader_name, m.role
     from files f join tenant_members m on m.tenant_id=f.tenant_id and m.user_id=$2
     join profiles p on p.id=f.uploaded_by where f.id=$1 and f.deleted_at is null`, [uuid.parse(fileId), userId]);
  if (!f) throw new AppError(404, 'NOT_FOUND', 'File not found.');
  return f;
}
export const canManage = (file: { uploaded_by: string; role: string }, userId: string) => {
  if (file.role !== 'owner' && file.uploaded_by !== userId) throw new AppError(403, 'FORBIDDEN', 'Only the uploader or a workspace owner can do that.');
};
