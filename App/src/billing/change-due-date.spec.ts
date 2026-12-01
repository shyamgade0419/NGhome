import { Prisma } from '@prisma/client';
import { BillingService } from './billing.service';

const D = (n: number) => new Prisma.Decimal(n);

function setup(bills: Record<string, unknown>[]) {
  const updates: Record<string, Record<string, unknown>> = {};
  const tx = {
    $queryRaw: jest.fn(),
    maintenanceBill: {
      findMany: jest.fn().mockResolvedValue(bills),
      update: jest.fn(({ where, data }) => (updates[where.id] = data)),
      aggregate: jest.fn().mockResolvedValue({ _sum: {} }),
    },
    billLineItem: { deleteMany: jest.fn() },
    billingPeriod: { update: jest.fn(), updateMany: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const prisma = {
    billingPeriod: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'p', societyId: 's', kind: 'REGULAR', status: 'PUBLISHED', periodMonth: 11, periodYear: 2026,
        dueDate: new Date('2026-11-09'),
      }),
    },
    $transaction: jest.fn((fn) => fn(tx)),
  };
  const notifications = { notifyQuietly: jest.fn() };
  const service = new BillingService(prisma as never, {} as never, {} as never, notifications as never);
  return { service, tx, updates };
}

const bill = (id: string, over: Record<string, unknown> = {}) => ({
  id, flatId: `f-${id}`, isPublished: true, totalAmount: D(1200), lateFee: D(200), paidAmount: D(0), ...over,
});

describe('changeDueDate', () => {
  it('takes the fine off an unpaid bill and one whose maintenance only was paid', async () => {
    const { service, tx, updates } = setup([bill('a'), bill('b', { paidAmount: D(1000) })]);
    const result = await service.changeDueDate('s', 'p', '2099-12-10', 'admin');

    expect(result).toMatchObject({ finesRemoved: 2, finesKept: 0, dueDate: '2099-12-10' });
    expect(updates.a).toMatchObject({ lateFeeAppliedAt: null, isPaid: false });
    expect(String(updates.a.pendingAmount)).toBe('1000');
    expect(updates.b).toMatchObject({ isPaid: true });
    expect(String(updates.b.pendingAmount)).toBe('0');
    expect(tx.billLineItem.deleteMany).toHaveBeenCalledTimes(2);
  });

  it('keeps a fine that has already been paid', async () => {
    const { service, tx, updates } = setup([bill('a', { paidAmount: D(1200) })]);
    const result = await service.changeDueDate('s', 'p', '2099-12-10', 'admin');

    expect(result).toMatchObject({ finesRemoved: 0, finesKept: 1 });
    expect(updates.a).toEqual({ dueDate: new Date('2099-12-10') });
    expect(tx.billLineItem.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses a past date without touching anything', async () => {
    const { service, tx } = setup([bill('a')]);
    await expect(service.changeDueDate('s', 'p', '2020-01-01', 'admin')).rejects.toThrow('future date');
    expect(tx.maintenanceBill.update).not.toHaveBeenCalled();
  });
});
