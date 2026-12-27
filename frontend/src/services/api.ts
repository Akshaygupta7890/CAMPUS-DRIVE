export const API = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
export interface Session { accessToken: string; refreshToken: string; expiresAt: number }
const KEY = 'campusdrive.session';
export const getSession = (): Session | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
export const setSession = (s: Session | null) => { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); window.dispatchEvent(new Event('session')); };
export class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

let refreshing: Promise<boolean> | null = null;
const refresh = () => (refreshing ??= (async () => {
  const s = getSession(); if (!s) return false;
  try {
    const r = await fetch(`${API}/api/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: s.refreshToken }) });
    if (!r.ok) { if (r.status === 401) setSession(null); return false; }
    setSession((await r.json()).data.session); return true;
  } catch { return false; }
})().finally(() => { refreshing = null; }));

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const s = getSession();
  let r: Response;
  try {
    r = await fetch(API + path, { method: opts.method ?? 'GET', headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(s ? { Authorization: `Bearer ${s.accessToken}` } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  } catch { throw new ApiError(0, 'NETWORK', 'Cannot reach the server. It may be waking up; try again in a minute.'); }
  if (r.status === 401 && retry && s && (await refresh())) return api(path, opts, false);
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401 && s) setSession(null);
    throw new ApiError(r.status, j?.error?.code ?? 'ERROR', j?.error?.message ?? 'Request failed.');
  }
  return j.data;
}

/** XHR, because fetch cannot report upload progress. */
export async function uploadFile(tenantId: string, file: File, onProgress: (pct: number) => void): Promise<any> {
  const s = getSession();
  if (s && s.expiresAt && s.expiresAt * 1000 < Date.now() + 60_000) await refresh();
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${API}/api/files`);
    x.setRequestHeader('Authorization', `Bearer ${getSession()?.accessToken}`);
    x.setRequestHeader('x-tenant-id', tenantId);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onerror = () => reject(new ApiError(0, 'NETWORK', 'Upload failed. Check your connection.'));
    x.onload = () => {
      let j: any; try { j = JSON.parse(x.responseText); } catch { /* non-JSON */ }
      x.status < 300 ? resolve(j.data) : reject(new ApiError(x.status, j?.error?.code ?? 'ERROR', j?.error?.message ?? 'Upload failed.'));
    };
    const form = new FormData(); form.append('file', file); x.send(form);
  });
}
