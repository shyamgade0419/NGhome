import { assertFutureDueDate } from './due-date';

describe('assertFutureDueDate', () => {
  // 1 Dec 2026, 02:00 in India (still 30 Nov in UTC).
  const now = new Date('2026-11-30T20:30:00.000Z');

  it('refuses a past date and today', () => {
    expect(() => assertFutureDueDate('2026-11-09', now)).toThrow('future date');
    expect(() => assertFutureDueDate('2026-12-01', now)).toThrow('future date');
  });

  it('accepts tomorrow, as a string or a stored date', () => {
    expect(() => assertFutureDueDate('2026-12-02', now)).not.toThrow();
    expect(() => assertFutureDueDate(new Date('2026-12-10T00:00:00.000Z'), now)).not.toThrow();
  });
});
