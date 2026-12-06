import { BillingService } from './billing.service';

const money = (n: number) => ({ toNumber: () => n });

function service() {
  const bill = {
    id: 'b1', flatId: 'f1', flatCode: '101', invoiceNumber: 'INV-1', isPaid: false, isPublished: true, notes: null,
    baseAmount: money(1000), waterCharges: money(0), adjustments: money(0), lateFee: money(0), otherCharges: money(0),
    flat: {
      creditBalance: money(0),
      memberships: [{ residencyType: 'OWNER', isPrimary: true, joinedAt: new Date(), user: { firstName: 'Asha', lastName: 'R', phone: '9000000001' } }],
    },
  };
  const prisma = {
    billingPeriod: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', periodYear: 2026, periodMonth: 11, dueDate: null, totalBilled: money(1000), totalCollected: money(0), totalPending: money(1000) }) },
    maintenanceBill: { findMany: jest.fn().mockResolvedValue([bill]), groupBy: jest.fn().mockResolvedValue([]) },
    waterMeterReading: { findMany: jest.fn().mockResolvedValue([]) },
    waterCostSummary: { findFirst: jest.fn().mockResolvedValue(null) },
    flatCreditEntry: { groupBy: jest.fn().mockResolvedValue([]) },
    flatContact: { findMany: jest.fn().mockResolvedValue([]) },
  };
  return new BillingService(prisma as never, {} as never, {} as never, {} as never);
}

describe('phone numbers on the maintenance statement', () => {
  it('gives a resident the names without the numbers', async () => {
    const { statements } = await service().getPeriodStatement('s1', 'p1', 'RESIDENT');
    expect(statements[0]).toMatchObject({ residentName: 'Asha R', residentPhone: null });
  });

  it('keeps the number for the admin, who sends the reminders', async () => {
    const { statements } = await service().getPeriodStatement('s1', 'p1', 'SOCIETY_ADMIN');
    expect(statements[0]).toMatchObject({ residentName: 'Asha R', residentPhone: '9000000001' });
  });
});
