import { describe, expect, it } from 'vitest';
import { schemas } from '../src/validators/schemas.js';

describe('request validation', () => {
  it('requires a strong password and matching confirmation on registration', () => {
    const base = { name: 'Ada Example', email: 'ada@example.com', password: 'secure-1234', confirmPassword: 'secure-1234' };
    expect(schemas.auth.register.body.safeParse(base).success).toBe(true);
    expect(schemas.auth.register.body.safeParse({ ...base, confirmPassword: 'different-123' }).success).toBe(false);
    expect(schemas.auth.register.body.safeParse({ ...base, password: 'weak' }).success).toBe(false);
  });

  it('rejects unrecognised task fields and invalid status filters', () => {
    expect(schemas.tasks.create.body.safeParse({ title: 'Write release notes', isAdmin: true }).success).toBe(false);
    expect(schemas.tasks.list.query.safeParse({ status: 'todo,unknown' }).success).toBe(false);
  });

  it('limits calendar requests to real local dates and ordered ranges', () => {
    expect(schemas.calendar.range.query.safeParse({ from: '2026-02-30', to: '2026-03-02' }).success).toBe(false);
    expect(schemas.calendar.range.query.safeParse({ from: '2026-03-02', to: '2026-03-01' }).success).toBe(false);
  });

  it('accepts supported avatar signatures and rejects spoofed image types', () => {
    const png = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
    png.write('IHDR', 12, 'ascii');
    expect(schemas.users.updateMe.body.safeParse({ avatarUrl: `data:image/png;base64,${png.toString('base64')}` }).success).toBe(true);
    const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0xff, 0xd9]);
    expect(schemas.users.updateMe.body.safeParse({ avatarUrl: `data:image/png;base64,${jpegBytes.toString('base64')}` }).success).toBe(false);
    expect(schemas.users.updateMe.body.safeParse({ avatarUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }).success).toBe(false);
  });
});
