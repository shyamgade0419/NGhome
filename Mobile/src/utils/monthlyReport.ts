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

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildMonthlyReportHtml(r: MonthlyReport, societyName: string): string {
  const b = r.balances;
  const row = (a: string, v: string, strong = false) =>
    `<tr${strong ? ' class="t"' : ''}><td>${esc(a)}</td><td class="r">${v}</td></tr>`;
  const cats = r.expenses.categories
    .map(
      (c) =>
        `<tr class="c"><td>${esc(c.name)}</td><td class="r">${rupees(c.total)}</td></tr>` +
        c.items
          .map(
            (i) =>
              `<tr class="i"><td>${esc(shortDay(i.date))} · ${esc(i.description)}${i.payee ? ` — ${esc(i.payee)}` : ''}</td><td class="r">${rupees(i.amount)}</td></tr>`,
          )
          .join(''),
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body{font-family:Helvetica,Arial,sans-serif;color:#1a1a1a;padding:24px;font-size:12px}
  h1{font-size:20px;margin:0}h2{font-size:14px;margin:20px 0 6px;border-bottom:2px solid #333;padding-bottom:3px}
  .sub{color:#666;margin:2px 0 0}table{width:100%;border-collapse:collapse}
  td{padding:4px 2px;border-bottom:1px solid #e5e5e5}.r{text-align:right;white-space:nowrap}
  .t td{font-weight:bold;border-top:2px solid #333}.c td{font-weight:bold;background:#f3f3f3}.i td{color:#444;padding-left:12px}
  .note{color:#b00;margin-top:6px}
  </style></head><body>
  <h1>${esc(societyName)}</h1>
  <p class="sub">Monthly report — ${esc(r.period.title)}</p>
  <h2>Maintenance collected</h2><table>
  ${row('Billed', rupees(r.collection.billed))}
  ${row('Collected', rupees(r.collection.collected), true)}
  ${row('Pending', rupees(r.collection.pending))}
  ${row('Flats paid', `${r.collection.flatsPaid} of ${r.collection.flatsTotal}`)}</table>
  <h2>Expenses</h2><table>${cats || row('No expenses this month', '')}${row('Total expenses', rupees(r.expenses.total), true)}</table>
  <h2>Account balance as of ${esc(longDay(b.asOf))}</h2><table>
  ${row('Corpus', rupees(b.corpus))}
  ${row('Regular maintenance', rupees(b.regular))}
  ${b.funds.map((f) => row(f.name, rupees(f.balance))).join('')}
  ${row('Total in the bank', rupees(b.bankTotal), true)}</table>
  ${b.fundsExceedBank ? '<p class="note">The funds add up to more than the bank holds; the books need a check.</p>' : ''}
  </body></html>`;
}
