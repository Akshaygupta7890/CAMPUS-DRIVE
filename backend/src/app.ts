import compression from 'compression';
import cors from 'cors';
import express, { ErrorRequestHandler, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { Pool } from 'pg';
import { Auth, Storage } from './services/providers';
import { authRoutes } from './routes/auth';
import { fileRoutes } from './routes/files';
import { shareRoutes } from './routes/share';
import { tenantRoutes } from './routes/tenants';
import { AppError, h } from './utils/http';

export interface Deps { pool: Pool; storage: Storage; auth: Auth; frontendUrl: string; publicApiUrl: string; rateLimits?: boolean }

export function createApp(d: Deps) {
  const app = express();
  app.set('trust proxy', 1); // Render terminates TLS in front of the app
  app.use(helmet(), compression(), cors({ origin: d.frontendUrl.split(',') }), express.json({ limit: '32kb' }));

  app.get('/health', h(async (_req, res) => {
    let database = 'connected';
    try { await d.pool.query('select 1'); } catch { database = 'disconnected'; }
    res.status(database === 'connected' ? 200 : 503).json({ status: database === 'connected' ? 'ok' : 'degraded', service: 'campusdrive-api', timestamp: new Date().toISOString(), database });
  }));

  // Limits are per signed-in user where possible: a whole campus can share one public IP.
  const limit = (max: number, byUser = false): RequestHandler => d.rateLimits === false ? (_q, _s, n) => n() : rateLimit({
    windowMs: 60_000, max, standardHeaders: true, legacyHeaders: false,
    ...(byUser ? { keyGenerator: (req: any) => req.user?.id ?? ipKeyGenerator(req.ip) } : {}),
    message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } },
  });

  const guard: RequestHandler = (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    (async () => {
      const user = token ? await d.auth.verify(token).catch(() => null) : null;
      if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in.');
      await d.pool.query('insert into profiles (id,email,full_name) values ($1,$2,$3) on conflict (id) do nothing', [user.id, user.email, user.fullName]);
      req.user = user; req.token = token!;
    })().then(() => next(), next);
  };

  app.use('/api/auth', authRoutes(d, guard, limit(60)));
  app.use(shareRoutes(d, guard, limit(120), limit(30, true)));
  app.use('/api/files', guard, limit(240, true), fileRoutes(d, limit(30, true)));
  app.use('/api/tenants', guard, limit(240, true), tenantRoutes(d));

  app.use((_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Route not found.')));
  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    let e = err instanceof AppError ? err : null;
    if (!e && err?.name === 'ZodError') e = new AppError(400, 'VALIDATION', err.issues.map((i: any) => `${i.path.join('.')}: ${i.message}`).join('; '));
    if (!e && err?.code === 'LIMIT_FILE_SIZE') e = new AppError(413, 'QUOTA_EXCEEDED', 'File is larger than the workspace quota.');
    if (!e && err?.code === '23505') e = new AppError(409, 'CONFLICT', 'That already exists. Please retry.');
    if (!e && err?.status && err.status < 500) e = new AppError(err.status, 'BAD_REQUEST', 'Malformed request.');
    // Log the route pattern, not the URL, so share tokens never reach logs.
    if (!e) console.error(req.method, req.route?.path ?? '-', err?.message);
    res.status(e?.status ?? 500).json({ success: false, error: { code: e?.code ?? 'INTERNAL', message: e?.message ?? 'Something went wrong.' } });
  };
  app.use(onError);
  return app;
}
