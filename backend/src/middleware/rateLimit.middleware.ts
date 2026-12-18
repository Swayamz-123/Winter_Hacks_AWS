import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AppError } from './notFound.middleware.js';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
  skipInTest?: boolean;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

/**
 * Creates a lightweight sliding-window in-memory rate limiter middleware.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, BucketEntry>();
  const skipInTest = options.skipInTest ?? true;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (skipInTest && env.NODE_ENV === 'test' && req.header('x-enforce-rate-limit') !== 'true') {
      next();
      return;
    }

    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix ?? 'global'}:${clientIp}`;

    // Periodic lazy eviction to prevent unbounded memory growth
    if (buckets.size > 5000) {
      for (const [k, entry] of buckets.entries()) {
        if (entry.resetAt <= now) {
          buckets.delete(k);
        }
      }
    }

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.maxRequests - existing.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new AppError(
          `Too many requests; retry in ${retryAfterSeconds}s`,
          429,
          'RATE_LIMIT_EXCEEDED',
        ),
      );
      return;
    }

    next();
  };
}
