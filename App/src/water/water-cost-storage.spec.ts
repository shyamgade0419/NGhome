import { WaterService } from './water.service';

/** The month's water cost is kept when readings are saved, and replaced when they are saved again. */
function setup() {
  const upsert = jest.fn().mockResolvedValue({});
  const tx = {
    waterBillingConfig: { update: jest.fn() },
    waterCostSummary: { upsert },
    waterMeterReading: { deleteMany: jest.fn(), create: jest.fn() },
  };
  const prisma = {
    billingPeriod: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', status: 'DRAFT', startDate: new Date() }) },
    flat: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'f1', flatCode: 'A1', waterMeterReversed: false },
        { id: 'f2', flatCode: 'A2', waterMeterReversed: false },
      ]),
    },
    waterBillingConfig: { findFirst: jest.fn().mockResolvedValue({ id: 'c1', config: {} }) },
    $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
  };
  return { service: new WaterService(prisma as never), upsert, tx };
}

const dto = {
  billingPeriodId: 'p1',
  readingDate: '2026-11-30',
  municipalWaterBill: 3000,
  tankerCost: 1000,
  commonElectricityBill: 2000,
  electricityWaterPercent: 50,
  readings: [
    { flatId: 'f1', openingReading: 100, closingReading: 110 },
    { flatId: 'f2', openingReading: 50, closingReading: 60 },
  ],
};

describe('water cost summary storage', () => {
  it('saves what the month cost along with the readings', async () => {
    const { service, upsert } = setup();
    await service.allocatePeriodWaterCosts('s1', dto);
    expect(upsert).toHaveBeenCalledTimes(1);
    const call = upsert.mock.calls[0][0];
    expect(call.where).toEqual({ billingPeriodId: 'p1' });
    const saved = call.create;
    expect(saved.societyId).toBe('s1');
    expect(Number(saved.municipalWaterBill)).toBe(3000);
    expect(Number(saved.tankerCost)).toBe(1000);
    expect(Number(saved.electricityWaterCost)).toBe(1000); // 50% of 2000
    expect(Number(saved.totalWaterCost)).toBe(5000);
    expect(Number(saved.totalUnits)).toBe(20);
    expect(Number(saved.ratePerUnit)).toBe(250);
  });

  it('replaces the saved cost when the readings are saved again', async () => {
    const { service, upsert } = setup();
    await service.allocatePeriodWaterCosts('s1', dto);
    await service.allocatePeriodWaterCosts('s1', { ...dto, tankerCost: 2000 });
    expect(upsert).toHaveBeenCalledTimes(2);
    const second = upsert.mock.calls[1][0];
    expect(Number(second.update.tankerCost)).toBe(2000);
    expect(Number(second.update.totalWaterCost)).toBe(6000);
    // Same period key both times, so there is still one row per month.
    expect(second.where).toEqual({ billingPeriodId: 'p1' });
  });

  it('saves nothing when the readings are rejected', async () => {
    const { service, upsert } = setup();
    await expect(
      service.allocatePeriodWaterCosts('s1', { ...dto, readings: [{ flatId: 'f1', openingReading: 10, closingReading: 5 }] }),
    ).rejects.toThrow();
    expect(upsert).not.toHaveBeenCalled();
  });
});
