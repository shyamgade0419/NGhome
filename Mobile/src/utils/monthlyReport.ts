/**
 * The monthly report of a closed month, as the API sends it, plus the PDF made from it and the name it is saved under.
 */
export interface ReportItem { date: string; description: string; payee: string | null; amount: number }
export interface ReportCategory { name: string; total: number; items: ReportItem[] }
export interface ReportFund { name: string; balance: number; visible: boolean }
export interface MonthlyReport {
  period: { id: string; year: number; month: number; title: string; closedAt: string | null };
  collection: { billed: number; collected: number; pending: number; flatsPaid: number; flatsTotal: number };
  expenses: { total: number; categories: ReportCategory[] };
  balances: { asOf: string; bankTotal: number; corpus: number; regular: number; funds: ReportFund[]; fundsExceedBank: boolean };
}

import { escapeHtml as esc, LetterheadSociety, letterheadDocument, periodLine } from './letterhead';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

export const rupees = (n: number): string =>
  `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** 2026-11-10 → 10 Nov. */
export function shortDay(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-').map(Number);
  return m >= 1 && m <= 12 ? `${d} ${MONTHS[m - 1]}` : iso;
}

/** 2026-12-05T10:00:00Z → 5 Dec 2026 (the day in the viewer's time zone). */
export function longDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** `Monthly-Report_November-2026_06-Dec-2026_1432.pdf` */
export function monthlyReportFileName(title: string, now: Date = new Date()): string {
  const month = title.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'Month';
  return `Monthly-Report_${month}_${pad(now.getDate())}-${MONTHS[now.getMonth()]}-${now.getFullYear()}_${pad(now.getHours())}${pad(now.getMinutes())}.pdf`;
}

const REPORT_CSS = `
  h2 { background: #14213D; color: #fff; font-size: 12px; margin: 14px 0 0; padding: 5px 8px; page-break-after: avoid; }
  table.data { width: 100%; border-collapse: collapse; }
  table.data td { padding: 4px 8px; border-bottom: 1px solid #ddd; }
  .r { text-align: right; white-space: nowrap; }
  tr.c td { background: #eef0f4; font-weight: bold; }
  tr.i td:first-child { padding-left: 20px; }
  tr.t td { font-weight: bold; border-top: 2px solid #14213D; }
  .note { color: #b00; margin-top: 6px; }`;

export function buildMonthlyReportHtml(r: MonthlyReport, society: LetterheadSociety): string {
  const b = r.balances;
  const row = (a: string, v: string, cls = '') =>
    `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(a)}</td><td class="r">${v}</td></tr>`;
  const cats = r.expenses.categories
    .map(
      (c) =>
        row(c.name, rupees(c.total), 'c') +
        c.items
          .map((i) => row(`${shortDay(i.date)} · ${i.description}${i.payee ? ` — ${i.payee}` : ''}`, rupees(i.amount), 'i'))
          .join(''),
    )
    .join('');
  return letterheadDocument({
    society,
    title: 'Monthly Maintenance Report',
    period: periodLine(r.period.year, r.period.month),
    css: REPORT_CSS,
    body: `
  <h2>Maintenance collected</h2><table class="data">
  ${row('Billed', rupees(r.collection.billed))}
  ${row('Collected', rupees(r.collection.collected), 't')}
  ${row('Pending', rupees(r.collection.pending))}
  ${row('Flats paid', `${r.collection.flatsPaid} of ${r.collection.flatsTotal}`)}</table>
  <h2>Expenses</h2><table class="data">${cats || row('No expenses this month', '')}${row('Total expenses', rupees(r.expenses.total), 't')}</table>
  <h2>Account balance as of ${esc(longDay(b.asOf))}</h2><table class="data">
  ${row('Corpus fund', rupees(b.corpus))}
  ${row('Regular maintenance', rupees(b.regular))}
  ${b.funds.map((f) => row(f.name, rupees(f.balance))).join('')}
  ${row('Total in the bank', rupees(b.bankTotal), 't')}</table>
  ${b.fundsExceedBank ? '<p class="note">The funds add up to more than the bank holds; the books need a check.</p>' : ''}`,
  });
}
