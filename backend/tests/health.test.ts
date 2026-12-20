import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';

describe('GET /api/v1/health', () => {
  const app = createApp();

  it('returns healthy status payload', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('healthy');
    expect(response.body.service).toBe('winter-hacks-backend');
    expect(typeof response.body.timestamp).toBe('string');
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
  });

  it('sets security headers from helmet', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('Not found handler', () => {
  const app = createApp();

  it('returns 404 JSON error for unknown routes', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found: GET /api/v1/does-not-exist',
      },
    });
  });

  it('returns 400 INVALID_JSON for malformed request bodies', async () => {
    const response = await request(app)
      .post('/api/v1/auth/dev-login')
      .set('Content-Type', 'application/json')
      .send('{broken json');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
  });
});

describe('Environment validation', () => {
  it('applies defaults when optional values are omitted', () => {
    const config = parseEnv({});

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(3000);
    expect(config.CORS_ORIGIN).toBe('http://localhost:5173');
    expect(config.SERVICE_NAME).toBe('winter-hacks-backend');
  });

  it('throws on invalid port value', () => {
    expect(() => parseEnv({ PORT: 'not-a-port' })).toThrow(
      /Invalid environment configuration/,
    );
  });
});
