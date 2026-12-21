import type { Express, NextFunction, Request, Response } from 'express';

/**
 * An error in one request stays with that request (audit, Dec 21 2026). Express 4 doesn't look at the promise an async
 * route returns: when it rejects, the caller never gets an answer, and Node stops the whole process, with everyone
 * else's answers in it. Called right after express(), so every route added later, in any module, is covered.
 */
export function answerRouteErrors(app: Express): void {
  const wrap = (fn: any): any => {
    if (Array.isArray(fn)) return fn.map(wrap);
    // Not a handler (a path), another app or router (it has its own handling), or an error handler (four arguments).
    if (typeof fn !== 'function' || fn.handle || fn.length > 3) return fn;
    return (req: Request, res: Response, next: NextFunction) => {
      const r = fn(req, res, next); // a plain throw is Express's to handle, as before
      if (r && typeof r.then === 'function') r.then(undefined, (e: any) => failed(e, req, res));
      return r;
    };
  };
  for (const verb of ['get', 'post', 'put', 'patch', 'delete', 'all', 'use'] as const) {
    const add = (app as any)[verb].bind(app);
    (app as any)[verb] = (...args: any[]) => (args.length === 1 && typeof args[0] === 'string' ? add(...args) : add(...args.map(wrap)));
  }
}

function failed(e: any, req: Request, res: Response): void {
  console.error(`[route] ${req.method} ${req.path} failed:`, e?.stack || e);
  if (res.writableEnded || res.destroyed) return;
  if (res.headersSent) { res.end(); return; } // an answer being streamed: the app sees it break off and offers to retry
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

/** A failed background job (nobody waits for it) is logged and doesn't stop the server. */
export function logLostErrors(on: { on: (event: 'unhandledRejection', f: (e: unknown) => void) => unknown } = process): void {
  on.on('unhandledRejection', (e: any) => console.error('[lost error]', e?.stack || e));
}
