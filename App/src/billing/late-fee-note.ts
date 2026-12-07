import { Prisma } from '@prisma/client';
import { LateFeeSettings, lastFreeDay, lateFeeAmount, lateFeeEnabled, isOverdue } from './late-fee';

/** The three late-fee placeholders of a reminder. All empty when no fine can still be avoided. */
export interface LateFeeVars {
  /** The fine, e.g. "200". */
  lateFee: string;
  /** The last day the bill can be paid without a fine, e.g. "10 Dec 2026". */
  lastFreeDate: string;
  /** A ready sentence: pay before that day or the fine is added. Empty when it does not apply. */
  lateFeeNote: string;
}

const NONE: LateFeeVars = { lateFee: '', lastFreeDate: '', lateFeeNote: '' };

const money = (d: Prisma.Decimal): string => Number(d).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/**
 * What a reminder says about the late fine. It only warns while the warning is true: the society has a fine switched on,
 * the bill is still inside its free days, and no fine has been put on it yet. Once the day has passed (or the fine is
 * on the bill) the amount owed already says everything, and the sentence is left out.
 */
export function lateFeeVars(
  settings: LateFeeSettings | null | undefined,
  bill: { pendingAmount: Prisma.Decimal; dueDate: Date; lateFeeAppliedAt: Date | null },
  now: Date,
): LateFeeVars {
  if (!settings || !lateFeeEnabled(settings)) return NONE;
  if (bill.lateFeeAppliedAt || isOverdue(bill.dueDate, settings.gracePeriodDays, now)) return NONE;
  const fee = lateFeeAmount(settings, bill.pendingAmount);
  if (fee.lessThanOrEqualTo(0)) return NONE;
  const last = lastFreeDay(bill.dueDate, settings.gracePeriodDays);
  const lastFreeDate = new Date(`${last}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return {
    lateFee: money(fee),
    lastFreeDate,
    lateFeeNote: `If the maintenance is not cleared by *${lastFreeDate}*, a late fee of *₹${money(fee)}* will be charged. To avoid the late fee, please clear the dues before *${lastFreeDate}*.`,
  };
}
