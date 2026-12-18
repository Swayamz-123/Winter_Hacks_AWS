import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

/**
 * Attaches a request correlation ID and emits structured JSON request logs without secrets or PII.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('x-request-id');
  const requestId = incomingId && incomingId.trim().length > 0 ? incomingId.trim() : randomUUID();
  const startMs = Date.now();

  res.setHeader('x-request-id', requestId);

  res.on('finish', () => {
    if (env.NODE_ENV === 'test') {
      return;
    }

    const logEntry = {
      level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      service: env.SERVICE_NAME,
      requestId,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      statusCode: res.statusCode,
      latencyMs: Date.now() - startMs,
      ...(req.user?.userId ? { actorId: req.user.userId, actorRole: req.user.role } : {}),
    };
    console.log(JSON.stringify(logEntry));
  });

  next();
}
