import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../middleware/notFound.middleware.js';
import type { AuthenticatedUser } from '../types/auth.js';
import { USER_ROLES, type UserRole } from '../types/domain.js';

interface DevTokenPayload {
  sub: string;
  role: UserRole;
  email?: string;
  name?: string;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

/**
 * Issues a signed HMAC-SHA256 JWT for local development testing only.
 */
export function issueDevToken(
  user: AuthenticatedUser,
  ttlSeconds = 60 * 60 * 8,
): string {
  if (env.NODE_ENV === 'production' || env.AUTH_MODE !== 'dev') {
    throw new AppError('Dev authentication is disabled', 403, 'DEV_AUTH_DISABLED');
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadObj: DevTokenPayload = {
    sub: user.userId,
    role: user.role,
    ...(user.email ? { email: user.email } : {}),
    ...(user.name ? { name: user.name } : {}),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const payload = base64UrlEncode(JSON.stringify(payloadObj));
  const signature = createHmac('sha256', env.DEV_AUTH_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');

  return `${header}.${payload}.${signature}`;
}

/**
 * Verifies a local development JWT and extracts the authenticated user claims.
 */
export function verifyDevToken(token: string): AuthenticatedUser {
  if (env.NODE_ENV === 'production' || env.AUTH_MODE !== 'dev') {
    throw new AppError('Dev authentication is disabled', 401, 'UNAUTHORIZED');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AppError('Invalid authorization token format', 401, 'INVALID_TOKEN');
  }

  const [header, payload, signature] = parts as [string, string, string];
  const expectedSig = createHmac('sha256', env.DEV_AUTH_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');

  const sigBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSig);
  if (
    sigBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(sigBuffer, expectedBuffer)
  ) {
    throw new AppError('Invalid authorization token signature', 401, 'INVALID_TOKEN');
  }

  let parsed: DevTokenPayload;
  try {
    parsed = JSON.parse(base64UrlDecode(payload)) as DevTokenPayload;
  } catch {
    throw new AppError('Malformed authorization token payload', 401, 'INVALID_TOKEN');
  }

  if (!parsed.sub || !USER_ROLES.includes(parsed.role)) {
    throw new AppError('Invalid token claims', 401, 'INVALID_TOKEN');
  }

  if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
    throw new AppError('Authorization token has expired', 401, 'TOKEN_EXPIRED');
  }

  return {
    userId: parsed.sub,
    role: parsed.role,
    ...(parsed.email ? { email: parsed.email } : {}),
    ...(parsed.name ? { name: parsed.name } : {}),
  };
}
