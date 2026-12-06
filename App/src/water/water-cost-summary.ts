import type { PrismaService } from '../prisma/prisma.service';

/** What a month's water cost was made of, in plain numbers for the apps. */
export interface WaterCostSummaryView {
  municipalWaterBill: number;
  tankerCost: number;
  commonElectricityBill: number;
  electricityWaterPercent: number;
  /** The share of the common electricity bill that ran the water pumps. */
  electricityWaterCost: number;
  totalWaterCost: number;
  totalUnits: number;
  ratePerUnit: number;
}

/** A flat's meter for one month as the apps show it, or null when none was recorded. */
export function meterView(
  r: { openingReading: { toNumber(): number }; closingReading: { toNumber(): number }; consumption: { toNumber(): number }; unit: string } | null | undefined,
) {
  return r
    ? { openingReading: r.openingReading.toNumber(), closingReading: r.closingReading.toNumber(), consumption: r.consumption.toNumber(), unit: r.unit }
    : null;
}

/** The saved breakdown for a period, or null for a month whose readings were saved before it was kept. */
export async function waterCostSummaryOf(
  prisma: Pick<PrismaService, 'waterCostSummary'>,
  societyId: string,
  periodId: string,
): Promise<WaterCostSummaryView | null> {
  const row = await prisma.waterCostSummary.findFirst({ where: { societyId, billingPeriodId: periodId } });
  if (!row) return null;
  return {
    municipalWaterBill: row.municipalWaterBill.toNumber(),
    tankerCost: row.tankerCost.toNumber(),
    commonElectricityBill: row.commonElectricityBill.toNumber(),
    electricityWaterPercent: row.electricityWaterPercent.toNumber(),
    electricityWaterCost: row.electricityWaterCost.toNumber(),
    totalWaterCost: row.totalWaterCost.toNumber(),
    totalUnits: row.totalUnits.toNumber(),
    ratePerUnit: row.ratePerUnit.toNumber(),
  };
}
