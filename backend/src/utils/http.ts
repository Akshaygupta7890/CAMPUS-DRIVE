import { NextFunction, Request, Response, RequestHandler } from 'express';
export class AppError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ success: true, data });
export const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next: NextFunction) => { fn(req, res).catch(next); };
