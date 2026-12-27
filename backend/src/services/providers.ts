import { createClient } from '@supabase/supabase-js';
import { systemConfig } from '../config/systemConfig';
import { AppError } from '../utils/http';

export interface Storage {
  put(path: string, data: Buffer, mime: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
  signedUrl(path: string, seconds: number, downloadName?: string): Promise<string>;
}
export interface AuthUser { id: string; email: string; fullName: string }
export interface Session { accessToken: string; refreshToken: string; expiresAt: number }
export interface Auth {
  signup(email: string, password: string, fullName: string): Promise<{ user: AuthUser; session: Session | null }>;
  login(email: string, password: string): Promise<{ user: AuthUser; session: Session }>;
  refresh(refreshToken: string): Promise<{ user: AuthUser; session: Session }>;
  logout(accessToken: string): Promise<void>;
  verify(accessToken: string): Promise<AuthUser | null>;
  forgotPassword(email: string, redirectTo: string): Promise<void>;
  resetPassword(accessToken: string, password: string): Promise<void>;
}

export function supabaseProviders(url: string, anonKey: string, serviceKey: string): { storage: Storage; auth: Auth } {
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, serviceKey, opts);
  const anon = () => createClient(url, anonKey, opts); // fresh per call: no shared session state
  const bucket = () => admin.storage.from(systemConfig.bucket);
  const must = (error: { message: string } | null) => { if (error) throw new Error(`storage: ${error.message}`); };
  const toUser = (u: any): AuthUser => ({ id: u.id, email: u.email, fullName: u.user_metadata?.full_name ?? '' });
  const toSession = (s: any): Session => ({ accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at });
  const authFail = (e: any, status: number, fallback: string): never => {
    if (e?.status === 429) throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.');
    throw new AppError(status, 'AUTH_FAILED', e?.code === 'user_already_exists' || e?.code === 'weak_password' ? e.message : fallback);
  };
  const verifier = anon();
  return {
    storage: {
      async put(p, d, mime) { must((await bucket().upload(p, d, { contentType: mime, upsert: false })).error); },
      async copy(a, b) { must((await bucket().copy(a, b)).error); },
      async remove(paths) { if (paths.length) must((await bucket().remove(paths)).error); },
      async signedUrl(p, seconds, downloadName) {
        const { data, error } = await bucket().createSignedUrl(p, seconds, downloadName ? { download: downloadName } : undefined);
        must(error); return data!.signedUrl;
      },
    },
    auth: {
      async signup(email, password, fullName) {
        const { data, error } = await anon().auth.signUp({ email, password, options: { data: { full_name: fullName } } });
        if (error || !data.user) authFail(error, 400, 'Could not create the account.');
        return { user: toUser(data.user), session: data.session ? toSession(data.session) : null };
      },
      async login(email, password) {
        const { data, error } = await anon().auth.signInWithPassword({ email, password });
        if (error || !data.session) authFail(error, 401, 'Incorrect email or password.');
        return { user: toUser(data.user), session: toSession(data.session) };
      },
      async refresh(t) {
        const { data, error } = await anon().auth.refreshSession({ refresh_token: t });
        if (error || !data.session) authFail(error, 401, 'Session expired. Please log in again.');
        return { user: toUser(data.user), session: toSession(data.session) };
      },
      async logout(t) { await admin.auth.admin.signOut(t, 'local'); },
      async verify(t) {
        const { data, error } = await verifier.auth.getClaims(t);
        const c: any = data?.claims;
        if (error || !c?.sub || c.role !== 'authenticated') return null;
        return { id: c.sub, email: c.email, fullName: c.user_metadata?.full_name ?? '' };
      },
      async forgotPassword(email, redirectTo) { await anon().auth.resetPasswordForEmail(email, { redirectTo }); },
      async resetPassword(t, password) {
        const { data, error } = await verifier.auth.getClaims(t);
        const c: any = data?.claims;
        // Only a session that came from an emailed link may set a password without the old one.
        if (error || !c?.sub || !c.amr?.some((a: any) => ['recovery', 'otp'].includes(a.method ?? a)))
          throw new AppError(401, 'INVALID_RESET', 'This reset link is invalid or has expired.');
        const r = await admin.auth.admin.updateUserById(c.sub, { password });
        if (r.error) authFail(r.error, 400, 'Could not update the password.');
      },
    },
  };
}
