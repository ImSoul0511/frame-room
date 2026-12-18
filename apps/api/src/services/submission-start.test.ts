import { it, expect, vi } from 'vitest';
import { requireSubmissionStart } from './collaboration.js';
it('allows submissions at or after the scheduled start in UTC+7 without a deadline lock', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2030-05-10T01:59:59Z'));
    const check = () => requireSubmissionStart('2030-05-10T09:00:00+07:00');
    expect(check).toThrow();
    vi.advanceTimersByTime(1000);
    expect(check).not.toThrow();
    vi.advanceTimersByTime(40 * 86400000);
    expect(check).not.toThrow();
  } finally {
    vi.useRealTimers();
  }
});
