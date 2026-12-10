import pino from 'pino';

// Structured JSON logs with secret redaction (docs/BACKEND-ARCHITECTURE.md §15).
export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : (process.env.LOG_LEVEL ?? 'info'),
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'res.headers["set-cookie"]',
      '*.password',
      '*.currentPassword',
      '*.newPassword',
      '*.token',
      '*.passwordHash',
      'resetUrl',
    ],
    censor: '[REDACTED]',
  },
});
