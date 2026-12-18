import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { issueDevToken, verifyDevToken } from '../src/services/auth.service.js';

describe('Authentication & RBAC', () => {
  const app = createApp();

  it('issues and verifies signed dev JWT tokens', async () => {
    const loginRes = await request(app).post('/api/v1/auth/dev-login').send({
      userId: 'admin-1',
      role: 'ADMIN',
      email: 'admin@blanketrun.local',
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTypeOf('string');

    const verified = verifyDevToken(loginRes.body.token);
    expect(verified).toEqual({
      userId: 'admin-1',
      role: 'ADMIN',
      email: 'admin@blanketrun.local',
    });

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.userId).toBe('admin-1');
  });

  it('rejects unauthenticated requests and tampered tokens with 401', async () => {
    const noAuth = await request(app).get('/api/v1/centers');
    expect(noAuth.status).toBe(401);

    const badToken = await request(app)
      .get('/api/v1/centers')
      .set('Authorization', 'Bearer invalid.token.sig');
    expect(badToken.status).toBe(401);
  });

  it('enforces RBAC on admin-only routes with 403', async () => {
    const volunteerToken = issueDevToken({ userId: 'vol-1', role: 'VOLUNTEER' });

    const res = await request(app)
      .post('/api/v1/centers')
      .set('Authorization', `Bearer ${volunteerToken}`)
      .send({
        name: 'Unauthorized Center',
        address: 'Somewhere',
        latitude: 28.6,
        longitude: 77.2,
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('forbids AUTH_MODE=dev in production environment configuration', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        AUTH_MODE: 'dev',
      }),
    ).toThrow(/AUTH_MODE=dev is forbidden/);
  });

  it('enforces rate limiting on auth endpoints when activated', async () => {
    const rateLimitedApp = createApp();
    let hit429 = false;
    for (let i = 0; i < 35; i += 1) {
      const res = await request(rateLimitedApp)
        .post('/api/v1/auth/dev-login')
        .set('x-enforce-rate-limit', 'true')
        .send({ userId: 'rate-user', role: 'VOLUNTEER' });
      if (res.status === 429) {
        hit429 = true;
        expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
