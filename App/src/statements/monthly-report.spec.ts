import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildMonthlyReport, groupExpenses, isMonthlyReport, residentView, ReportInputs } from './monthly-report';
import { StatementsService } from './statements.service';

const D = (n: number) => new Prisma.Decimal(n);
const at = (iso: string) => new Date(iso);

const inputs: ReportInputs = {
  period: { id: 'p1', periodYear: 2026, periodMonth: 11, closedAt: at('2026-12-05T10:00:00Z'), totalBilled: D(100000), totalCollected: D(85000), totalPending: D(15000) },
  flats: { paid: 17, total: 20 },
  expenses: [
    { category: 'Electricity', description: 'Common area bill', payee: 'BESCOM', amount: D(12000), date: at('2026-11-10T00:00:00Z') },
    { category: 'Electricity', description: 'Lift power', payee: null, amount: D(3000), date: at('2026-11-03T00:00:00Z') },
    { category: 'Repairs', description: 'Gate motor', payee: 'Raju', amount: D(4500.5), date: at('2026-11-20T00:00:00Z') },
    { category: null, description: 'Stationery', payee: null, amount: D(250), date: at('2026-11-21T00:00:00Z') },
  ],
  salaries: [
    { name: 'Ravi', designation: 'Security', amount: D(15000), date: at('2026-11-30T00:00:00Z') },
    { name: 'Sita', designation: null, amount: D(9000), date: at('2026-11-30T00:00:00Z') },
  ],
  accounts: [{ id: 'a1', name: 'Savings', currentBalance: D(250000) }, { id: 'a2', name: 'Cash', currentBalance: D(5000) }],
  funds: [
    { id: 'f1', name: 'Corpus', kind: 'CORPUS', currentBalance: D(150000), isVisibleToResidents: true },
    { id: 'f2', name: 'Ganesh Fund', kind: 'OTHER', currentBalance: D(20000), isVisibleToResidents: true },
    { id: 'f3', name: 'Legal reserve', kind: 'OTHER', currentBalance: D(10000), isVisibleToResidents: false },
  ],
  asOf: at('2026-12-05T10:00:00Z'),
};

describe('expenses, item by item', () => {
  const { total, categories } = groupExpenses(inputs.expenses, inputs.salaries);

  it('totals everything spent, salaries included', () => {
    expect(total).toBe(43750.5);
  });
  it('groups under each category, biggest first, with the items in date order', () => {
    expect(categories.map((c) => [c.name, c.total])).toEqual([['Salaries', 24000], ['Electricity', 15000], ['Repairs', 4500.5], ['Other', 250]]);
    expect(categories.find((c) => c.name === 'Electricity')!.items.map((i) => i.date)).toEqual(['2026-11-03', '2026-11-10']);
  });
  it('names each salary by person and role', () => {
    expect(categories[0].items.map((i) => i.description)).toEqual(['Salary — Ravi (Security)', 'Salary — Sita']);
  });
});

describe('the monthly report', () => {
  const report = buildMonthlyReport(inputs);

  it('carries what was collected', () => {
    expect(report.collection).toEqual({ billed: 100000, collected: 85000, pending: 15000, flatsPaid: 17, flatsTotal: 20 });
    expect(report.period.title).toBe('November 2026');
  });
  it('splits the bank into corpus, regular maintenance and each fund, adding up to the bank', () => {
    const b = report.balances;
    expect(b.bankTotal).toBe(255000);
    expect(b.corpus).toBe(150000);
    expect(b.regular).toBe(75000); // 255000 − 150000 − 20000 − 10000
    expect(b.funds.map((f) => [f.name, f.balance])).toEqual([['Ganesh Fund', 20000], ['Legal reserve', 10000]]);
    expect(b.corpus + b.regular + b.funds.reduce((t, f) => t + f.balance, 0)).toBe(b.bankTotal);
    expect(b.asOf).toBe('2026-12-05T10:00:00.000Z');
    expect(b.fundsExceedBank).toBe(false);
  });
  it('says so when the funds claim more than the bank holds', () => {
    const r = buildMonthlyReport({ ...inputs, accounts: [{ id: 'a1', name: 'Savings', currentBalance: D(100000) }] });
    expect(r.balances.fundsExceedBank).toBe(true);
  });
  it('shows residents a private fund only as part of "Other funds", with the totals still adding up', () => {
    const view = residentView(report).balances;
    expect(view.funds.map((f) => [f.name, f.balance])).toEqual([['Ganesh Fund', 20000], ['Other funds', 10000]]);
    expect(view.corpus + view.regular + view.funds.reduce((t, f) => t + f.balance, 0)).toBe(view.bankTotal);
    expect(JSON.stringify(view)).not.toContain('Legal reserve');
  });
  it('leaves the funds alone when none is private', () => {
    const open = buildMonthlyReport({ ...inputs, funds: inputs.funds.map((f) => ({ ...f, isVisibleToResidents: true })) });
    expect(residentView(open).balances.funds).toHaveLength(2);
  });
  it('recognises what it wrote, and not an empty statement row', () => {
    expect(isMonthlyReport(report)).toBe(true);
    expect(isMonthlyReport({})).toBe(false);
    expect(isMonthlyReport(null)).toBe(false);
  });
});

describe('reading the report of a month', () => {
  function service(status: string, content: unknown) {
    const prisma = {
      billingPeriod: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', status, closedById: 'u1', periodYear: 2026, periodMonth: 11 }) },
      monthlyStatement: { findUnique: jest.fn().mockResolvedValue({ content }) },
    };
    return new StatementsService(prisma as never);
  }
  const stored = buildMonthlyReport(inputs);

  it('is not available until the month is closed, to anyone', async () => {
    await expect(service('PUBLISHED', stored).monthlyReport('s1', 'p1', false)).rejects.toThrow(BadRequestException);
    await expect(service('PAID', stored).monthlyReport('s1', 'p1', true)).rejects.toThrow('once the month is closed');
  });
  it('gives the admin the stored report as written', async () => {
    const r = await service('CLOSED', stored).monthlyReport('s1', 'p1', false);
    expect(r.balances.funds.map((f) => f.name)).toContain('Legal reserve');
  });
  it('gives a resident the same report without the private fund named', async () => {
    const r = await service('CLOSED', stored).monthlyReport('s1', 'p1', true);
    expect(JSON.stringify(r)).not.toContain('Legal reserve');
    expect(r.expenses.total).toBe(43750.5);
  });
});
