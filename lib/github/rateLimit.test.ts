import { describe, it, expect } from 'vitest';
import { msUntilReset, shouldThrottle } from './rateLimit';

describe('msUntilReset', () => {
  it('returns the remaining milliseconds until reset', () => {
    const now = Date.parse('2026-06-28T00:00:00.000Z');
    const resetAt = '2026-06-28T00:00:30.000Z';
    expect(msUntilReset(resetAt, now)).toBe(30_000);
  });

  it('returns 0 when reset is already in the past', () => {
    const now = Date.parse('2026-06-28T00:01:00.000Z');
    const resetAt = '2026-06-28T00:00:00.000Z';
    expect(msUntilReset(resetAt, now)).toBe(0);
  });

  it('returns 0 exactly at reset time', () => {
    const now = Date.parse('2026-06-28T00:00:00.000Z');
    expect(msUntilReset('2026-06-28T00:00:00.000Z', now)).toBe(0);
  });
});

describe('shouldThrottle', () => {
  it('throttles when remaining is below the default threshold (100)', () => {
    expect(shouldThrottle(99)).toBe(true);
  });

  it('does not throttle at the threshold boundary', () => {
    expect(shouldThrottle(100)).toBe(false);
  });

  it('does not throttle when plenty remain', () => {
    expect(shouldThrottle(5000)).toBe(false);
  });

  it('respects a custom threshold', () => {
    expect(shouldThrottle(150, 200)).toBe(true);
    expect(shouldThrottle(250, 200)).toBe(false);
  });
});
