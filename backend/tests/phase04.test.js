import { describe, expect, it } from 'vitest';
import { nextOccurrence } from '../src/services/scheduler.service.js';

describe('recurring task schedule calculation', () => {
  it('advances daily and custom schedules by their interval', () => {
    expect(nextOccurrence(new Date('2026-11-26T10:00:00.000Z'), { frequency: 'daily', interval: 2 }).toISOString()).toBe('2026-11-28T10:00:00.000Z');
    expect(nextOccurrence(new Date('2026-11-26T10:00:00.000Z'), { frequency: 'custom', interval: 3 }).toISOString()).toBe('2026-11-29T10:00:00.000Z');
  });

  it('uses selected weekdays and clamps monthly dates to month end', () => {
    expect(nextOccurrence(new Date('2026-11-26T10:00:00.000Z'), { frequency: 'weekly', interval: 1, weekdays: [1, 5] }).toISOString()).toBe('2026-11-27T10:00:00.000Z');
    expect(nextOccurrence(new Date('2026-01-31T10:00:00.000Z'), { frequency: 'monthly', interval: 1, dayOfMonth: 31 }).toISOString()).toBe('2026-02-28T10:00:00.000Z');
  });

  it('keeps yearly dates valid in non-leap years', () => {
    expect(nextOccurrence(new Date('2024-02-29T10:00:00.000Z'), { frequency: 'yearly', interval: 1 }).toISOString()).toBe('2025-02-28T10:00:00.000Z');
  });
});
