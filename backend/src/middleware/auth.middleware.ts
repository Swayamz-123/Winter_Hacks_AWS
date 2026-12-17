import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { verifyDevToken } from '../services/auth.service.js';
import { verifyCognitoToken } from '../services/cognito.service.js';
import type { UserRole } from '../types/domain.js';
import { AppError } from './notFound.middleware.js';

/**
 * Verifies the Bearer token (dev JWT locally or Cognito JWT in cloud) and attaches req.user.
 */
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new AppError('Missing or invalid Authorization header', 401, 'UNAUTHORIZED'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next(new AppError('Empty bearer token', 401, 'UNAUTHORIZED'));
    return;
  }

  try {
    if (env.AUTH_MODE === 'dev') {
      req.user = verifyDevToken(token);
      next();
      return;
    }

    req.user = await verifyCognitoToken(token);
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Enforces role-based access control on the authenticated user.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          `Role ${req.user.role} is not permitted for this operation`,
          403,
          'FORBIDDEN',
        ),
      );
      return;
    }

    next();
  };
}

/**
 * Extracts and validates optional Idempotency-Key header.
 */
export function getIdempotencyKey(req: Request): string | undefined {
  const raw = req.header('Idempotency-Key') ?? req.header('x-idempotency-key');
  if (!raw) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 128) {
    throw new AppError('Invalid Idempotency-Key header', 400, 'INVALID_IDEMPOTENCY_KEY');
  }
  return trimmed;
}
