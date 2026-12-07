import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { WhatsappService } from './whatsapp.service';

const money = (n: number) => new Prisma.Decimal(n);
const NOW = new Date('2026-12-07T06:00:00Z'); // 11:30 IST

/** `count` unpaid flats, each with a registered resident who has a phone number. */
function setup(opts: { count: number; linked?: boolean; taken?: Set<string> }) {
  const created: Array<{ dedupeKey: string; sendAfter?: Date; body: string; toPhone: string }> = [];
  const bills = Array.from({ length: opts.count }, (_, i) => ({
    id: `b${i}`, flatId: `f${i}`, flatCode: `A-${i + 1}`, invoiceNumber: `INV-${i}`, pendingAmount: money(3500), totalAmount: money(3500),
    dueDate: new Date('2026-12-10T00:00:00Z'), lateFeeAppliedAt: null,
  }));
  const memberships = bills.map((b, i) => ({
    flatId: b.flatId, userId: `u${i}`, residencyType: 'OWNER', isPrimary: true, joinedAt: new Date(),
    user: { firstName: 'Res', lastName: `${i}`, phone: `98765${String(10000 + i)}` },
  }));
  const prisma = {
    societyConfiguration: {
      findUnique: jest.fn().mockResolvedValue({
        additionalConfig: { whatsapp: { enabled: true } },
        lateFeeType: 'FIXED', lateFeeValue: money(200), lateFeeMaxAmount: null, gracePeriodDays: 0,
      }),
    },
    society: {
      findUnique: jest.fn().mockResolvedValue({ whatsappAllowed: true, isActive: true, deletedAt: null, whatsappSessionId: opts.linked === false ? null : 'sess', whatsappProvider: 'OPENWA', name: 'Green Park', displayName: null }),
    },
    billingPeriod: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', periodMonth: 12, periodYear: 2026 }) },
    maintenanceBill: { findMany: jest.fn().mockResolvedValue(bills) },
    societyMembership: { findMany: jest.fn().mockResolvedValue(memberships) },
    flatContact: { findMany: jest.fn().mockResolvedValue([]) },
    whatsappMessage: {
      create: jest.fn(async ({ data }: { data: { dedupeKey: string; sendAfter?: Date; body: string; toPhone: string } }) => {
        if (opts.taken?.has(data.dedupeKey)) throw new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
        created.push(data);
        return {};
      }),
    },
  };
  const store = { creds: jest.fn().mockResolvedValue({ baseUrl: 'x', apiKey: 'y' }) };
  const cloud = { isLinked: jest.fn().mockResolvedValue(false) };
  return { service: new WhatsappService(prisma as never, store as never, cloud as never), created };
}

describe('reminding all unpaid flats from the society number', () => {
  it('sends 40 or fewer straight away, in one batch', async () => {
    const { service, created } = setup({ count: 40 });
    const r = await service.enqueueBulkReminders('s1', 'p1', { now: NOW });
    expect(r).toMatchObject({ queued: 40, batches: 1, batchSize: 40 });
    expect(created.every((m) => m.sendAfter?.getTime() === NOW.getTime())).toBe(true);
  });

  it('holds every batch of 40 after the first back by its own gap', async () => {
    const { service, created } = setup({ count: 95 });
    const r = await service.enqueueBulkReminders('s1', 'p1', { now: NOW });
    expect(r.queued).toBe(95);
    expect(r.batches).toBe(3);
    const at = (i: number) => (created[i].sendAfter!.getTime() - NOW.getTime()) / 60_000;
    expect([at(0), at(39), at(40), at(79), at(80), at(94)]).toEqual([0, 0, 20, 20, 40, 40]);
  });

  it('puts the late fee line in the message and queues it for the flat\'s own number', async () => {
    const { service, created } = setup({ count: 1 });
    await service.enqueueBulkReminders('s1', 'p1', { now: NOW });
    expect(created[0].body).toContain('a late fee of *₹200* will be charged');
    expect(created[0].body).toContain('*10 Dec 2026*');
    expect(created[0].toPhone).toBe('919876510000');
  });

  it('does not message a flat twice on one day, and does not count it into a batch', async () => {
    const { service, created } = setup({ count: 3, taken: new Set(['reminder:f1:2026-12-07']) });
    const r = await service.enqueueBulkReminders('s1', 'p1', { now: NOW });
    expect(r.queued).toBe(2);
    expect(r.alreadyQueued).toBe(1);
    expect(created.map((m) => m.dedupeKey)).toEqual(['reminder:f0:2026-12-07', 'reminder:f2:2026-12-07']);
  });

  it('refuses, and queues nothing, when the society has no linked number', async () => {
    const { service, created } = setup({ count: 3, linked: false });
    await expect(service.enqueueBulkReminders('s1', 'p1', { now: NOW })).rejects.toThrow(BadRequestException);
    expect(created).toHaveLength(0);
  });
});
