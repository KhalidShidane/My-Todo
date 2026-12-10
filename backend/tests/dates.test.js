import { describe, expect, it } from 'vitest';
import { addDaysToKey, endOfLocalDate, startOfLocalDate, toDateKey } from '../src/utils/dates.js';

describe('time zone date helpers', () => {
  it('uses the local calendar day for Africa/Nairobi', () => {
    const start = startOfLocalDate('2026-11-26', 'Africa/Nairobi');
    const end = endOfLocalDate('2026-11-26', 'Africa/Nairobi');
    expect(start.toISOString()).toBe('2026-11-25T21:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-26T20:59:59.999Z');
    expect(toDateKey(start, 'Africa/Nairobi')).toBe('2026-11-26');
  });

  it('adds calendar days across month and year boundaries', () => {
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
  });
});
