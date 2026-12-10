import { describe, expect, it } from 'vitest';
import { verifyOrigin } from '../src/middleware/security.js';
import { COOKIE_NAMES } from '../src/config/constants.js';
import { setConfig } from '../src/config/env.js';

describe('CSRF origin verification', () => {
  setConfig({ NODE_ENV: 'test', CORS_ORIGINS: ['https://app.example.com'] });

  const request = ({ origin, referer, cookies = {} } = {}) => ({
    method: 'POST',
    cookies,
    get: (name) => name === 'origin' ? origin : name === 'referer' ? referer : undefined,
  });

  it('allows configured browser origins and rejects untrusted origins', () => {
    let error;
    verifyOrigin(request({ origin: 'https://app.example.com' }), {}, (value) => { error = value; });
    expect(error).toBeUndefined();
    verifyOrigin(request({ origin: 'https://attacker.example' }), {}, (value) => { error = value; });
    expect(error?.code).toBe('ORIGIN_NOT_ALLOWED');
    verifyOrigin(request({ referer: 'not a valid URL' }), {}, (value) => { error = value; });
    expect(error?.code).toBe('ORIGIN_NOT_ALLOWED');
  });

  it('allows headerless server requests only when they carry no auth cookies', () => {
    let error;
    verifyOrigin(request(), {}, (value) => { error = value; });
    expect(error).toBeUndefined();
    verifyOrigin(request({ cookies: { [COOKIE_NAMES.access]: 'copied-token' } }), {}, (value) => { error = value; });
    expect(error?.code).toBe('ORIGIN_REQUIRED');
  });
});
