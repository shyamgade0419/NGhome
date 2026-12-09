import { buildMonthlyReportHtml, monthlyReportFileName, rupees, shortDay, MonthlyReport } from '@/utils/monthlyReport';

const report: MonthlyReport = {
  period: { id: 'p', year: 2026, month: 11, title: 'November 2026', closedAt: '2026-12-05T10:00:00Z' },
  collection: { billed: 100000, collected: 85000, pending: 15000, flatsPaid: 17, flatsTotal: 20 },
  expenses: {
    total: 15000,
    categories: [{ name: 'Electricity', total: 15000, items: [{ date: '2026-11-10', description: 'Lift <power>', payee: 'BESCOM', amount: 15000 }] }],
  },
  balances: { asOf: '2026-12-05T10:00:00Z', bankTotal: 255000, corpus: 150000, regular: 85000, funds: [{ name: 'Ganesh Fund', balance: 20000, visible: true }], fundsExceedBank: false },
};

describe('monthly report', () => {
  it('names the file by month and the time it was made', () => {
    expect(monthlyReportFileName('November 2026', new Date(2026, 11, 6, 14, 32))).toBe('Monthly-Report_November-2026_06-Dec-2026_1432.pdf');
  });
  it('formats rupees and days', () => {
    expect(rupees(1234567.5)).toBe('₹12,34,567.5');
    expect(shortDay('2026-11-10')).toBe('10 Nov');
  });
  it('puts collection, items and every balance in the PDF, escaping text', () => {
    const html = buildMonthlyReportHtml(report, 'Green <Acres>');
    for (const s of ['Green &lt;Acres&gt;', '₹85,000', 'Electricity', 'Lift &lt;power&gt; — BESCOM', 'Corpus', '₹1,50,000', 'Regular maintenance', 'Ganesh Fund', '₹20,000', '₹2,55,000']) {
      expect(html).toContain(s);
    }
  });
});
