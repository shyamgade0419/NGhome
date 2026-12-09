/**
 * The monthly report: one page a society can post to its group once a month is closed.
 *
 *   1. what was collected in maintenance,
 *   2. what was spent that month, item by item under its category (salaries included),
 *   3. where the money is on the day the month was closed — the bank total split into the corpus, the regular
 *      maintenance money and each named fund (Ganesh Fund, …).
 *
 * It is written down when the month is closed and read back from there, so it never changes under people's feet:
 * the balances are the balances of that day, whatever has been paid in since. Residents see the same report, except that
 * a fund the committee keeps out of residents' sight is folded into one "Other funds" line so the parts still add up.
 *
 * The arithmetic is pure and tested on its own; only `loadMonthlyReport` and `saveMonthlyReport` touch the database.
 */
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { buildFundSummary } from '../funds/fund-summary';
import { monthRange, monthTitle } from '../common/books-lock';

export interface ReportItem {
  /** YYYY-MM-DD */
  date: string;
  description: string;
  payee: string | null;
  amount: number;
}
export interface ReportCategory {
  name: string;
  total: number;
  items: ReportItem[];
}
export interface ReportFund {
  name: string;
  balance: number;
  /** Whether residents may see this fund on its own line. */
  visible: boolean;
}
export interface MonthlyReport {
  version: 1;
  period: { id: string; year: number; month: number; title: string; closedAt: string | null };
  collection: { billed: number; collected: number; pending: number; flatsPaid: number; flatsTotal: number };
  expenses: { total: number; categories: ReportCategory[] };
  balances: {
    /** When these balances were taken: the moment the month was closed. */
    asOf: string;
    bankTotal: number;
    corpus: number;
    /** Maintenance and general money: what the bank holds that no fund has claimed. */
    regular: number;
    funds: ReportFund[];
    /** True when the funds claim more than the bank holds (the parts cannot all be real). */
    fundsExceedBank: boolean;
  };
}

const num = (d: Prisma.Decimal | number | string): number => Number(new Prisma.Decimal(d).toFixed(2));
const day = (d: Date): string => d.toISOString().slice(0, 10);

export interface ReportInputs {
  period: {
    id: string; periodYear: number; periodMonth: number; closedAt: Date | null;
    totalBilled: Prisma.Decimal; totalCollected: Prisma.Decimal; totalPending: Prisma.Decimal;
  };
  flats: { paid: number; total: number };
  expenses: Array<{ category: string | null; description: string; payee: string | null; amount: Prisma.Decimal; date: Date }>;
  salaries: Array<{ name: string; designation: string | null; amount: Prisma.Decimal; date: Date }>;
  accounts: Array<{ id: string; name: string; currentBalance: Prisma.Decimal }>;
  funds: Array<{ id: string; name: string; kind: 'CORPUS' | 'OTHER'; currentBalance: Prisma.Decimal; isVisibleToResidents: boolean }>;
  asOf: Date;
}

/** Group paid expenses (and salaries, as their own category) into categories with totals, biggest first. */
export function groupExpenses(
  expenses: ReportInputs['expenses'],
  salaries: ReportInputs['salaries'],
): { total: number; categories: ReportCategory[] } {
  const byName = new Map<string, { total: Prisma.Decimal; items: Array<ReportItem & { at: number }> }>();
  const add = (name: string, item: ReportItem & { at: number }, amount: Prisma.Decimal) => {
    const row = byName.get(name) ?? { total: new Prisma.Decimal(0), items: [] };
    row.total = row.total.plus(amount);
    row.items.push(item);
    byName.set(name, row);
  };
  for (const e of expenses) {
    add(e.category?.trim() || 'Other', { date: day(e.date), at: e.date.getTime(), description: e.description, payee: e.payee, amount: num(e.amount) }, e.amount);
  }
  for (const s of salaries) {
    const who = s.designation ? `${s.name} (${s.designation})` : s.name;
    add('Salaries', { date: day(s.date), at: s.date.getTime(), description: `Salary — ${who}`, payee: s.name, amount: num(s.amount) }, s.amount);
  }
  const categories = [...byName.entries()]
    .map(([name, row]) => ({
      name,
      total: num(row.total),
      items: row.items.sort((a, b) => a.at - b.at).map(({ at: _at, ...item }) => item),
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const total = categories.reduce((t, c) => t.plus(c.total), new Prisma.Decimal(0));
  return { total: num(total), categories };
}

export function buildMonthlyReport(i: ReportInputs): MonthlyReport {
  const summary = buildFundSummary(i.accounts, i.funds);
  const otherFunds = i.funds.filter((f) => f.kind !== 'CORPUS');
  return {
    version: 1,
    period: {
      id: i.period.id,
      year: i.period.periodYear,
      month: i.period.periodMonth,
      title: monthTitle({ year: i.period.periodYear, month: i.period.periodMonth }),
      closedAt: i.period.closedAt ? i.period.closedAt.toISOString() : null,
    },
    collection: {
      billed: num(i.period.totalBilled),
      collected: num(i.period.totalCollected),
      pending: num(i.period.totalPending),
      flatsPaid: i.flats.paid,
      flatsTotal: i.flats.total,
    },
    expenses: groupExpenses(i.expenses, i.salaries),
    balances: {
      asOf: i.asOf.toISOString(),
      bankTotal: num(summary.bankTotal),
      corpus: num(summary.corpus.total),
      regular: num(summary.generalBalance),
      funds: otherFunds.map((f) => ({ name: f.name, balance: num(f.currentBalance), visible: f.isVisibleToResidents })),
      fundsExceedBank: summary.fundsExceedBank,
    },
  };
}

/**
 * What a resident is shown: a fund the committee keeps private is not named. Its money is folded into one "Other funds"
 * line, so the corpus + regular + funds still add up to the bank total.
 */
export function residentView(report: MonthlyReport): MonthlyReport {
  const shown = report.balances.funds.filter((f) => f.visible);
  const hidden = report.balances.funds.filter((f) => !f.visible);
  const folded = hidden.reduce((t, f) => t.plus(f.balance), new Prisma.Decimal(0));
  return {
    ...report,
    balances: {
      ...report.balances,
      funds: hidden.length > 0 ? [...shown, { name: 'Other funds', balance: num(folded), visible: true }] : shown,
    },
  };
}

/** Does stored content look like a report we wrote (an older, empty statement row does not). */
export function isMonthlyReport(content: unknown): content is MonthlyReport {
  return !!content && typeof content === 'object' && (content as { version?: unknown }).version === 1;
}

type Db = Pick<PrismaService, 'expense' | 'salaryRecord' | 'maintenanceBill' | 'account' | 'fund'>;

/** Read everything the report is made of, as it stands right now. */
export async function loadMonthlyReport(
  prisma: Db,
  societyId: string,
  period: ReportInputs['period'],
  now: Date = new Date(),
): Promise<MonthlyReport> {
  const range = monthRange({ year: period.periodYear, month: period.periodMonth });
  const [expenses, salaries, paid, total, accounts, funds] = await Promise.all([
    prisma.expense.findMany({
      where: { societyId, status: 'PAID', expenseDate: { gte: range.gte, lt: range.lt } },
      select: { description: true, vendorPayee: true, amount: true, expenseDate: true, category: { select: { name: true } } },
    }),
    prisma.salaryRecord.findMany({
      where: { societyId, status: 'PAID', salaryMonth: period.periodMonth, salaryYear: period.periodYear },
      select: { netSalary: true, paymentDate: true, createdAt: true, employee: { select: { name: true, designation: true } } },
    }),
    prisma.maintenanceBill.count({ where: { societyId, billingPeriodId: period.id, isPublished: true, isPaid: true } }),
    prisma.maintenanceBill.count({ where: { societyId, billingPeriodId: period.id, isPublished: true } }),
    prisma.account.findMany({ where: { societyId, isActive: true }, select: { id: true, name: true, currentBalance: true } }),
    prisma.fund.findMany({
      where: { societyId, isActive: true },
      select: { id: true, name: true, kind: true, currentBalance: true, isVisibleToResidents: true },
    }),
  ]);
  return buildMonthlyReport({
    period,
    flats: { paid, total },
    expenses: expenses.map((e) => ({ category: e.category?.name ?? null, description: e.description, payee: e.vendorPayee, amount: e.amount, date: e.expenseDate })),
    salaries: salaries.map((s) => ({ name: s.employee.name, designation: s.employee.designation, amount: s.netSalary, date: s.paymentDate ?? s.createdAt })),
    accounts,
    funds,
    asOf: now,
  });
}

/**
 * Write the report down for a closed month (replacing an earlier one) and publish it to residents, whose list only shows
 * published statements. Totals on the statement row are kept in step so the older statement screens agree with it.
 */
export async function saveMonthlyReport(
  prisma: Db & Pick<PrismaService, 'monthlyStatement'>,
  societyId: string,
  period: ReportInputs['period'],
  closedById: string | null,
  now: Date = new Date(),
): Promise<MonthlyReport> {
  const report = await loadMonthlyReport(prisma, societyId, period, now);
  const content = report as unknown as Prisma.InputJsonValue;
  const sums = {
    totalMaintenance: period.totalBilled,
    totalCollected: period.totalCollected,
    totalPending: period.totalPending,
    totalExpenses: new Prisma.Decimal(report.expenses.total),
    content,
    isPublished: true,
    publishedAt: now,
    publishedById: closedById,
  };
  await prisma.monthlyStatement.upsert({
    where: { billingPeriodId: period.id },
    create: {
      societyId,
      billingPeriodId: period.id,
      title: `${report.period.title} — Monthly Report`,
      periodYear: period.periodYear,
      periodMonth: period.periodMonth,
      ...sums,
    },
    update: sums,
  });
  return report;
}
