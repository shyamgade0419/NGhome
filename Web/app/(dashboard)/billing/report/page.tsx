'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Printer } from 'lucide-react';
import { billingApi, statementsApi } from '@/lib/api/endpoints';
import { PrintLetterhead } from '@/components/pdf/Letterhead';
import { Header } from '@/components/layout/Header';
import { PageContainer } from '@/components/layout/PageContainer';
import { Card } from '@/components/ui/Card';
import { PageSpinner } from '@/components/ui/Spinner';
import { formatCurrency, cn } from '@/lib/utils';
import { reportFileTitle, shortDay, longDay, periodLine } from '@/lib/monthlyReport';

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function Line({ label, value, strong, sub }: { label: string; value: string; strong?: boolean; sub?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-4 py-1', sub ? 'pl-4 text-sm text-slate-500' : 'text-sm text-slate-800', strong && 'font-semibold text-slate-900')}>
      <span>{label}</span>
      <span className="whitespace-nowrap">{value}</span>
    </div>
  );
}

export default function MonthlyReportPage() {
  const { data: periodsRaw, isLoading: periodsLoading } = useQuery({
    queryKey: ['published-periods'],
    queryFn: () => billingApi.listPublishedPeriods().then((r: any) => r.data ?? r),
  });
  const closed: any[] = (Array.isArray(periodsRaw) ? periodsRaw : []).filter((p: any) => p.status === 'CLOSED');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId = selectedId ?? closed[0]?.id ?? null;

  const { data: report, isLoading, isError } = useQuery({
    queryKey: ['monthly-report', activeId],
    queryFn: () => statementsApi.monthlyReport(activeId!).then((r: any) => r.data?.data ?? r.data ?? r),
    enabled: !!activeId,
  });

  // The browser suggests the page title as the PDF's file name, so give it the month and the time.
  function printPdf() {
    const previous = document.title;
    document.title = reportFileTitle(report?.period?.title ?? 'Month');
    window.print();
    setTimeout(() => { document.title = previous; }, 1000);
  }

  const b = report?.balances;
  return (
    <>
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 14mm; }
          nav, aside, header, [data-sidebar], .no-print { display: none !important; }
          body { background: white !important; }
        }
      `}</style>
      <Header title="Monthly Report" subtitle="Collection, expenses and balances of a closed month" />
      <PageContainer className="space-y-6">
        <PrintLetterhead title="Monthly Maintenance Report" period={report ? periodLine(report.period.year, report.period.month) : ''} />
        {periodsLoading ? (
          <PageSpinner />
        ) : closed.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white py-16 text-center">
            <FileText size={40} className="mx-auto mb-4 text-slate-300" />
            <p className="text-sm font-medium text-slate-600">No monthly report yet</p>
            <p className="mt-1 text-xs text-slate-400">A month&apos;s report appears here once its maintenance sheet is closed.</p>
          </div>
        ) : (
          <>
            <div className="no-print flex flex-wrap items-center gap-2">
              {closed.map((p: any) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={cn(
                    'rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
                    activeId === p.id
                      ? 'bg-primary-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-primary-300 hover:text-primary-700',
                  )}
                >
                  {MONTH_NAMES[p.periodMonth]} {p.periodYear}
                </button>
              ))}
              {report && (
                <button onClick={printPdf} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <Printer size={14} /> Download PDF
                </button>
              )}
            </div>

            {isLoading ? (
              <PageSpinner />
            ) : isError || !report || !b ? (
              <p className="text-sm text-slate-500">Couldn&apos;t load this report.</p>
            ) : (
              <Card className="mx-auto max-w-2xl space-y-5 p-6 print:max-w-none print:border-0 print:p-0 print:pb-8 print:shadow-none">
                <div className="print:hidden">
                  <h2 className="text-xl font-bold text-slate-900">Monthly report</h2>
                  <p className="text-sm text-slate-500">{report.period.title}</p>
                </div>

                <section>
                  <h3 className="mb-1 border-b-2 border-slate-800 pb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">Maintenance collected</h3>
                  <Line label="Billed" value={formatCurrency(report.collection.billed)} />
                  <Line label="Collected" value={formatCurrency(report.collection.collected)} strong />
                  <Line label="Pending" value={formatCurrency(report.collection.pending)} />
                  <Line label="Flats paid" value={`${report.collection.flatsPaid} of ${report.collection.flatsTotal}`} />
                </section>

                <section>
                  <h3 className="mb-1 border-b-2 border-slate-800 pb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">Expenses</h3>
                  {report.expenses.categories.length === 0 && <p className="py-1 text-sm text-slate-500">No expenses this month.</p>}
                  {report.expenses.categories.map((c: any) => (
                    <div key={c.name} className="mb-2">
                      <Line label={c.name} value={formatCurrency(c.total)} strong />
                      {c.items.map((i: any, n: number) => (
                        <Line key={n} sub label={`${shortDay(i.date)} · ${i.description}${i.payee ? ` — ${i.payee}` : ''}`} value={formatCurrency(i.amount)} />
                      ))}
                    </div>
                  ))}
                  <div className="border-t-2 border-slate-800 pt-1">
                    <Line label="Total expenses" value={formatCurrency(report.expenses.total)} strong />
                  </div>
                </section>

                <section>
                  <h3 className="mb-1 border-b-2 border-slate-800 pb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">Account balance as of {longDay(b.asOf)}</h3>
                  <Line label="Corpus fund" value={formatCurrency(b.corpus)} />
                  <Line label="Regular maintenance" value={formatCurrency(b.regular)} />
                  {b.funds.map((f: any) => <Line key={f.name} label={f.name} value={formatCurrency(f.balance)} />)}
                  <div className="border-t-2 border-slate-800 pt-1">
                    <Line label="Total in the bank" value={formatCurrency(b.bankTotal)} strong />
                  </div>
                  {b.fundsExceedBank && <p className="mt-2 text-xs text-red-600">The funds add up to more than the bank holds; the books need a check.</p>}
                </section>
                <p className="text-xs text-slate-400">Balances are as on the day the month was closed.</p>
              </Card>
            )}
          </>
        )}
      </PageContainer>
    </>
  );
}
