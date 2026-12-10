import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { setConfig } from '../src/config/env.js';

describe('HTTP API shell', () => {
  let app;
  beforeAll(() => {
    setConfig({ NODE_ENV: 'test', TRUST_PROXY: 0, CORS_ORIGINS: ['http://localhost:5173'], RATE_LIMIT_ENABLED: false });
    app = createApp();
  });

  it('returns a readiness status when MongoDB is disconnected', async () => {
    const response = await request(app).get('/health');
    expect(response.status).toBe(503);
    expect(response.body.data.database).toBe('disconnected');
  });

  it('protects task routes before any database lookup', async () => {
    const response = await request(app).get('/api/v1/tasks');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('protects Phase 04 saved-view, notification, and admin endpoints', async () => {
    for (const path of ['/api/v1/saved-views', '/api/v1/notifications', '/api/v1/admin/overview']) {
      const response = await request(app).get(path);
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('rejects public attempts to choose a privileged role or tenant', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'New User', email: 'new@example.com', password: 'a-long-valid-password', role: 'super_admin', tenantId: '000000000000000000000001',
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('protects AI Study Planner and AI admin endpoints', async () => {
    for (const [method, path] of [['get', '/api/v1/study-plans'], ['get', '/api/v1/study-plans/stats'], ['get', '/api/v1/study-plans/ai-status'], ['post', '/api/v1/study-plans'], ['get', '/api/v1/study-plans/000000000000000000000001'], ['post', '/api/v1/study-plans/000000000000000000000001/tasks'], ['get', '/api/v1/admin/ai-usage']]) {
      const response = await request(app)[method](path);
      expect(response.status).toBe(401);
    }
  });

  it('requires authentication for tenant management APIs', async () => {
    for (const path of ['/api/v1/workspace', '/api/v1/admin/tenants']) {
      const response = await request(app).get(path);
      expect(response.status).toBe(401);
    }
  });
});
