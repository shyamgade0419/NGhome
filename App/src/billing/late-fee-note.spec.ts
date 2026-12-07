import { Prisma } from '@prisma/client';
import { lateFeeVars } from './late-fee-note';
import { DEFAULT_REMINDER_TEMPLATE, renderReminder } from './reminder-template';

const fixed200 = { lateFeeType: 'FIXED', lateFeeValue: new Prisma.Decimal(200), lateFeeMaxAmount: null, gracePeriodDays: 0 };
const bill = { pendingAmount: new Prisma.Decimal(3500), dueDate: new Date('2026-12-10T00:00:00Z'), lateFeeAppliedAt: null as Date | null };
const before = new Date('2026-12-07T06:00:00Z');

describe('late fee note on a reminder', () => {
  it('warns with the amount and the last free day while the bill is inside its free days', () => {
    const v = lateFeeVars(fixed200, bill, before);
    expect(v.lateFee).toBe('200');
    expect(v.lastFreeDate).toBe('10 Dec 2026');
    expect(v.lateFeeNote).toBe(
      'If the maintenance is not cleared by *10 Dec 2026*, a late fee of *₹200* will be charged. To avoid the late fee, please clear the dues before *10 Dec 2026*.',
    );
  });

  it('counts the grace days into the last free day', () => {
    expect(lateFeeVars({ ...fixed200, gracePeriodDays: 5 }, bill, before).lastFreeDate).toBe('15 Dec 2026');
  });

  it('says nothing when the society charges no fine', () => {
    expect(lateFeeVars({ ...fixed200, lateFeeType: null }, bill, before).lateFeeNote).toBe('');
    expect(lateFeeVars(null, bill, before).lateFeeNote).toBe('');
  });

  it('says nothing once the free days are over or the fine is already on the bill', () => {
    expect(lateFeeVars(fixed200, bill, new Date('2026-12-12T06:00:00Z')).lateFeeNote).toBe('');
    expect(lateFeeVars(fixed200, { ...bill, lateFeeAppliedAt: new Date() }, before).lateFeeNote).toBe('');
  });

  it('works out a percentage fine on what is unpaid, within its cap', () => {
    const pct = { lateFeeType: 'PERCENTAGE', lateFeeValue: new Prisma.Decimal(10), lateFeeMaxAmount: new Prisma.Decimal(300), gracePeriodDays: 0 };
    expect(lateFeeVars(pct, bill, before).lateFee).toBe('300');
    expect(lateFeeVars(pct, { ...bill, pendingAmount: new Prisma.Decimal(1000) }, before).lateFee).toBe('100');
  });

  it('goes into the default reminder, and leaves no gap when there is nothing to say', () => {
    const base = { name: 'Asha', flat: 'A-101', month: 'December 2026', amount: '3,500', total: '3,500', dueDate: '10 Dec 2026', invoice: 'I', society: 'S', upi: '' };
    const withNote = renderReminder(DEFAULT_REMINDER_TEMPLATE, { ...base, ...lateFeeVars(fixed200, bill, before) });
    expect(withNote).toContain('a late fee of *₹200* will be charged');
    const without = renderReminder(DEFAULT_REMINDER_TEMPLATE, { ...base, ...lateFeeVars(null, bill, before) });
    expect(without).not.toMatch(/\n{3,}/);
    expect(without).not.toContain('{');
  });
});
