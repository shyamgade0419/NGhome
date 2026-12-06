import type { PrismaService } from '../prisma/prisma.service';

/**
 * What a bill is made of, in the words the society uses on the Maintenance Sheet: general maintenance, the
 * water meter (previous reading, current reading, units) and the water charge, then the total. Shared by the
 * "your bill is ready" WhatsApp message and the payment receipt, so both say the same thing.
 */
export interface BillBreakdown {
  generalMaintenance: number;
  /** The meter for the month; null when no reading was recorded for the flat. */
  water: { previous: number; current: number; units: number; unit: string } | null;
  waterCharge: number;
  /** Late fine, discount / surcharge and other charges, each shown only when it is not zero. */
  extras: Array<{ label: string; amount: number }>;
  total: number;
}

type Money = { toNumber(): number };
interface BillRow {
  flatId: string;
  billingPeriodId: string;
  baseAmount: Money;
  waterCharges: Money;
  adjustments: Money;
  lateFee: Money;
  otherCharges: Money;
  totalAmount: Money;
}
interface ReadingRow { flatId: string; billingPeriodId: string | null; openingReading: Money; closingReading: Money; consumption: Money; unit: string }

export function breakdownOf(bill: BillRow, reading: ReadingRow | null | undefined): BillBreakdown {
  const adjustments = bill.adjustments.toNumber();
  const extras = [
    { label: 'Late fine', amount: bill.lateFee.toNumber() },
    { label: adjustments < 0 ? 'Discount' : 'Surcharge', amount: adjustments },
    { label: 'Other charges', amount: bill.otherCharges.toNumber() },
  ].filter((e) => e.amount !== 0);
  return {
    generalMaintenance: bill.baseAmount.toNumber(),
    water: reading
      ? { previous: reading.openingReading.toNumber(), current: reading.closingReading.toNumber(), units: reading.consumption.toNumber(), unit: reading.unit }
      : null,
    waterCharge: bill.waterCharges.toNumber(),
    extras,
    total: bill.totalAmount.toNumber(),
  };
}

/** The breakdown of each bill given, keyed by the bill's id. */
export async function breakdownsFor(
  prisma: Pick<PrismaService, 'waterMeterReading'>,
  societyId: string,
  bills: Array<BillRow & { id: string }>,
): Promise<Map<string, BillBreakdown>> {
  const out = new Map<string, BillBreakdown>();
  if (bills.length === 0) return out;
  const readings = await prisma.waterMeterReading.findMany({
    where: { societyId, billingPeriodId: { in: [...new Set(bills.map((b) => b.billingPeriodId))] }, flatId: { in: [...new Set(bills.map((b) => b.flatId))] } },
  });
  for (const b of bills) {
    const r = readings.find((x) => x.flatId === b.flatId && x.billingPeriodId === b.billingPeriodId);
    out.set(b.id, breakdownOf(b, r));
  }
  return out;
}

const rupees = (n: number): string => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const reading = (n: number): string => String(Math.round(n * 1000) / 1000);
const signed = (n: number): string => (n < 0 ? `-${rupees(-n)}` : rupees(n));

/** The breakdown as WhatsApp lines (`*bold*` is WhatsApp's own markup). */
export function breakdownLines(b: BillBreakdown): string[] {
  const lines = ['*Bill breakdown*', `General Maintenance: ${rupees(b.generalMaintenance)}`];
  if (b.water) {
    lines.push(`Previous Reading: ${reading(b.water.previous)}`, `Current Reading: ${reading(b.water.current)}`, `Units Consumed: ${reading(b.water.units)} ${b.water.unit}`);
  }
  if (b.water || b.waterCharge !== 0) lines.push(`Water Charge: ${rupees(b.waterCharge)}`);
  for (const e of b.extras) lines.push(`${e.label}: ${signed(e.amount)}`);
  lines.push(`*Total: ${rupees(b.total)}*`);
  return lines;
}
