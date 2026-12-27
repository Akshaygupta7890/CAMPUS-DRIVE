export const bytes = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`;
export const when = (d: string) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const typeLabel = (m: string) => m.includes('pdf') ? 'PDF' : m.includes('png') ? 'PNG' : m.includes('jpeg') ? 'JPG' : 'DOCX';
export const actionLabel: Record<string, string> = { 'file.uploaded': 'Uploaded', 'file.downloaded': 'Downloaded', 'file.deleted': 'Deleted', 'file.restored': 'Restored', 'share.created': 'Share link created', 'share.revoked': 'Share link revoked', 'member.joined': 'Joined workspace', 'member.removed': 'Member removed', 'organization.created': 'Workspace created' };
export async function download(get: () => Promise<{ url: string }>) { const { url } = await get(); window.location.assign(url); }
