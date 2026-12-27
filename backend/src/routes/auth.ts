import { Router, RequestHandler } from 'express';
import { z } from 'zod';
import type { Deps } from '../app';
import { h, ok } from '../utils/http';

const email = z.string().trim().toLowerCase().email();
const password = z.string().min(8, 'at least 8 characters').max(72);

export function authRoutes(d: Deps, guard: RequestHandler, limiter: RequestHandler) {
  const r = Router();
  r.use(limiter);
  r.post('/signup', h(async (req, res) => {
    const b = z.object({ email, password, fullName: z.string().trim().min(2).max(80) }).parse(req.body);
    ok(res, await d.auth.signup(b.email, b.password, b.fullName), 201);
  }));
  r.post('/login', h(async (req, res) => {
    const b = z.object({ email, password: z.string().min(1).max(72) }).parse(req.body);
    ok(res, await d.auth.login(b.email, b.password));
  }));
  r.post('/refresh', h(async (req, res) => ok(res, await d.auth.refresh(z.object({ refreshToken: z.string().min(1) }).parse(req.body).refreshToken))));
  r.post('/forgot-password', h(async (req, res) => {
    await d.auth.forgotPassword(z.object({ email }).parse(req.body).email, `${d.frontendUrl.split(',')[0]}/reset-password`);
    ok(res, { message: 'If that account exists, a reset email has been sent.' });
  }));
  r.post('/reset-password', h(async (req, res) => {
    const b = z.object({ accessToken: z.string().min(1), password }).parse(req.body);
    await d.auth.resetPassword(b.accessToken, b.password);
    ok(res, { message: 'Password updated.' });
  }));
  r.post('/logout', guard, h(async (req, res) => { await d.auth.logout(req.token); ok(res, {}); }));
  const me = async (id: string) => (await d.pool.query('select id, full_name, email, avatar_url, created_at from profiles where id=$1', [id])).rows[0];
  r.get('/me', guard, h(async (req, res) => ok(res, await me(req.user.id))));
  r.patch('/me', guard, h(async (req, res) => {
    const b = z.object({ fullName: z.string().trim().min(2).max(80) }).parse(req.body);
    await d.pool.query('update profiles set full_name=$2, updated_at=now() where id=$1', [req.user.id, b.fullName]);
    ok(res, await me(req.user.id));
  }));
  return r;
}
