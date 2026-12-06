'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Receipt, Download, ChevronDown, ChevronUp, CheckCircle2, Clock, AlertCircle, Copy, Check, Smartphone, ExternalLink, Paperclip, X } from 'lucide-react';
import { billingApi, onlinePaymentsApi, societyApi } from '@/lib/api/endpoints';
import { isOpen, outcomeMessage } from '@/lib/onlinePayments';
import type { OnlineOutcome } from '@/lib/onlinePayments';
import { useAuth } from '@/lib/auth/AuthContext';
import { Header } from '@/components/layout/Header';
import { PageContainer } from '@/components/layout/PageContainer';
import { Card } from '@/components/ui/Card';
import { PageSpinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatCurrency, formatDate, parseDecimalLike, cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { localDay } from '@/lib/localDay';

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * "Pay online": the society's own Razorpay page (UPI apps, cards, netbanking). Opens in a new tab; this card then asks the
 * server where the payment stands every few seconds, and the bill updates by itself the moment Razorpay confirms it.
 * Shown only when the society has switched online payments on.
 */
function PayOnlineCard({ bill, owed, onPaid }: { bill: any; owed: number; onPaid: () => void }) {
  const { data: available } = useQuery({
    queryKey: ['online-payments-available'],
    queryFn: () => onlinePaymentsApi.available().then((r: any) => (r.data ?? r) as { enabled: boolean }),
    staleTime: 60_000,
  });
  const [amountText, setAmountText] = useState(owed > 0 ? owed.toFixed(2) : '');
  const [starting, setStarting] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<OnlineOutcome | null>(null);
  const done = useRef(false);

  async function check(id: string) {
    try {
      const res: any = await onlinePaymentsApi.status(id);
      const o = (res.data ?? res) as { outcome: OnlineOutcome };
      setOutcome(o.outcome);
      if (!isOpen(o.outcome) && !done.current) {
        done.current = true;
        const m = outcomeMessage(o.outcome);
        if (m?.kind === 'error') toast.error(m.text);
        else if (m) toast.success(m.text);
        setOrderId(null);
        if (o.outcome === 'PAID' || o.outcome === 'NEEDS_REVIEW') onPaid();
      }
    } catch {
      /* try again on the next tick */
    }
  }

  useEffect(() => {
    if (!orderId) return;
    done.current = false;
    const t = setInterval(() => void check(orderId), 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (!available?.enabled) return null;
  const amount = parseFloat(amountText) > 0 ? parseFloat(amountText) : 0;

  async function pay() {
    if (amount <= 0) { toast.error('Enter the amount you are paying'); return; }
    // Opened straight from the click, so the browser does not take it for a pop-up; pointed at Razorpay once we have the page.
    const tab = window.open('', '_blank');
    setStarting(true);
    try {
      const res: any = await onlinePaymentsApi.start({ maintenanceBillId: bill.id, amount: amount.toFixed(2) });
      const order = res.data ?? res;
      if (tab) tab.location.href = order.url; else window.location.href = order.url;
      setOutcome('WAITING');
      setOrderId(order.id);
    } catch (e: any) {
      tab?.close();
      const m = e?.response?.data?.message;
      toast.error(Array.isArray(m) ? m.join(', ') : (m ?? 'Could not start the payment'));
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="rounded-xl border border-green-200 bg-green-50/50 p-4 space-y-3">
      <p className="text-xs font-semibold text-green-800 uppercase tracking-wide">Pay online</p>
      {orderId ? (
        <div className="space-y-2" role="status">
          <p className="text-sm text-slate-700">Waiting for your payment. Finish it in the Razorpay tab; this page updates by itself.</p>
          <div className="flex gap-2">
            <button onClick={() => void check(orderId)} className="rounded-lg border border-green-300 bg-white px-3 py-1.5 text-xs font-semibold text-green-800 hover:bg-green-50">Check now</button>
            <button onClick={() => { setOrderId(null); setOutcome(null); }} className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:text-slate-800">Stop waiting</button>
          </div>
          {outcome && outcome !== 'WAITING' && <p className="text-xs text-slate-500">{OUTCOME_HINT[outcome]}</p>}
        </div>
      ) : (
        <>
          <div className="text-center">
            <label htmlFor="online-amount" className="text-xs text-slate-500">Amount to pay (₹)</label>
            <input
              id="online-amount"
              type="number"
              min="0"
              step="0.01"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              className="mx-auto mt-1 block w-48 rounded-lg border border-green-200 bg-white px-3 py-2 text-center text-2xl font-bold text-green-800 focus:outline-none focus:ring-2 focus:ring-green-400"
            />
          </div>
          <button
            onClick={() => void pay()}
            disabled={starting || amount <= 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-green-700 py-3 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50"
          >
            <ExternalLink size={15} />
            {starting ? 'Opening…' : `Pay ${formatCurrency(amount)} online`}
          </button>
          <p className="text-center text-[11px] text-slate-500">UPI apps, cards or netbanking, on Razorpay&apos;s secure page. Your bill is updated as soon as it is paid.</p>
        </>
      )}
    </div>
  );
}

const OUTCOME_HINT: Record<OnlineOutcome, string> = {
  WAITING: '',
  PAID: '',
  NEEDS_REVIEW: '',
  EXPIRED: 'That page expired.',
  FAILED: 'That payment did not go through.',
};

function UpiPayCard({
  bill,
  upiId,
  societyName,
  verificationRequired,
  owed,
  onPaid,
}: {
  bill: any;
  upiId: string;
  societyName: string;
  verificationRequired: boolean;
  /** Everything the flat owes — this bill and any earlier month still unpaid. */
  owed: number;
  onPaid: () => void;
}) {
  const [utr, setUtr] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<File | null>(null);
  // A payment clears the oldest month first, so what to pay is everything owed, not this bill alone. The
  // resident can pay more: anything above what is owed is kept as an advance for the next bill.
  const [amountText, setAmountText] = useState(owed > 0 ? owed.toFixed(2) : '');
  const pending = parseFloat(amountText) > 0 ? parseFloat(amountText) : 0;
  const earlier = Math.max(0, owed - parseDecimalLike(bill.pendingAmount));
  const advance = Math.max(0, Math.round((pending - owed) * 100) / 100);

  const upiLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(societyName)}&am=${pending}&tn=${encodeURIComponent(`Invoice ${bill.invoiceNumber}`)}&cu=INR`;

  function copyUpi() {
    navigator.clipboard.writeText(upiId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function submitPayment() {
    if (pending <= 0) { toast.error('Enter the amount you are paying'); return; }
    if (!utr.trim()) { toast.error('Please enter your UTR / transaction ID'); return; }
    if (!bill?.id || !bill?.billingPeriodId) { toast.error('Bill information missing. Please refresh and try again.'); return; }
    setSubmitting(true);
    try {
      // Was POSTing to /api/backend/payments/submit — the backend route is
      // POST /payments, no /submit suffix, so this always 404'd through
      // the generic proxy. Also switched to the dedicated multipart route
      // (like the payment-proof download route) so a receipt can be
      // attached — the generic proxy can't carry a file's binary body.
      const form = new FormData();
      form.append('maintenanceBillId', bill.id);
      form.append('billingPeriodId', bill.billingPeriodId);
      form.append('amount', String(pending));
      form.append('paymentDate', localDay());
      form.append('paymentMethod', 'UPI');
      form.append('utrNumber', utr.trim());
      if (receipt) form.append('proof', receipt);

      const res = await fetch('/api/backend-file/payments', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? 'Payment submission failed');

      const payment = data.data ?? data;
      if (payment.autoApproved) {
        toast.success('✅ Payment confirmed! Bill marked as paid.');
      } else {
        toast.success('Payment submitted! Admin will verify shortly.');
      }
      onPaid();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-xl border border-primary-200 bg-primary-50/40 p-4 space-y-4">
      <p className="text-xs font-semibold text-primary-700 uppercase tracking-wide">Pay via UPI</p>

      {/* UPI ID row */}
      <div className="flex items-center gap-2">
        <div className="flex-1 rounded-lg border border-primary-200 bg-white px-3 py-2 font-mono text-sm text-slate-800 select-all">
          {upiId}
        </div>
        <button
          onClick={copyUpi}
          className="flex items-center gap-1.5 rounded-lg border border-primary-200 bg-white px-3 py-2 text-xs font-medium text-primary-700 hover:bg-primary-50 transition-colors"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>

      {/* Amount */}
      <div className="text-center">
        <label htmlFor="pay-amount" className="text-xs text-slate-500">Amount to pay (₹)</label>
        <input
          id="pay-amount"
          type="number"
          min="0"
          step="0.01"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          className="mx-auto mt-1 block w-48 rounded-lg border border-primary-200 bg-white px-3 py-2 text-center text-2xl font-bold text-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-400"
        />
        {advance > 0 && (
          <p className="text-xs text-emerald-700 mt-1">
            {formatCurrency(advance)} more than you owe is kept as an <strong>advance</strong> and adjusted against your next bill.
          </p>
        )}
        {earlier > 0 && (
          <p className="text-xs text-amber-700 mt-1">
            Includes {formatCurrency(earlier)} from earlier months. Payments clear the oldest month first.
          </p>
        )}
        <p className="text-xs text-slate-400 mt-1">Ref: Invoice {bill.invoiceNumber}</p>
      </div>

      {/* Open UPI App button */}
      <a
        href={upiLink}
        className="flex items-center justify-center gap-2 w-full rounded-xl bg-primary-600 text-white py-3 text-sm font-semibold hover:bg-primary-700 active:scale-95 transition-all"
      >
        <Smartphone size={16} />
        Open UPI App (GPay / PhonePe / Paytm)
      </a>

      {/* Divider */}
      <div className="relative flex items-center gap-3">
        <div className="flex-1 border-t border-slate-200" />
        <span className="text-xs text-slate-400">After paying</span>
        <div className="flex-1 border-t border-slate-200" />
      </div>

      {/* UTR entry */}
      <div className="space-y-2">
        <label className="text-xs font-medium text-slate-600">
          Enter UTR / Transaction ID from your UPI app
        </label>
        <input
          type="text"
          value={utr}
          onChange={(e) => setUtr(e.target.value)}
          placeholder="e.g. 426101234567"
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-400 placeholder:text-slate-300"
        />

        {/* Receipt / screenshot — optional, the actual proof admin
            verifies against instead of just trusting the UTR text. */}
        <label className="text-xs font-medium text-slate-600 block">
          Receipt / Screenshot (optional)
        </label>
        {receipt ? (
          <div className="flex items-center gap-2 rounded-lg border border-primary-200 bg-white px-3 py-2">
            <Paperclip size={14} className="text-primary-600 flex-shrink-0" />
            <span className="flex-1 truncate text-xs text-slate-700">{receipt.name}</span>
            <button onClick={() => setReceipt(null)} className="text-slate-400 hover:text-slate-600 flex-shrink-0">
              <X size={14} />
            </button>
          </div>
        ) : (
          <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-600 hover:bg-primary-50 cursor-pointer transition-colors">
            <Paperclip size={14} className="text-primary-600" />
            Attach a photo or PDF of your receipt
            <input
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
            />
          </label>
        )}

        <button
          onClick={submitPayment}
          disabled={submitting || !utr.trim()}
          className="w-full rounded-xl bg-green-600 text-white py-2.5 text-sm font-semibold hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {submitting ? 'Confirming…' : 'Confirm Payment'}
        </button>
        <p className="text-[11px] text-center text-slate-400">
          {verificationRequired
            ? 'Admin will verify your UTR and confirm within 24 hrs.'
            : '✅ Payment will be auto-confirmed once submitted.'}
        </p>
      </div>
    </div>
  );
}

function BillCard({ bill, owed, upiId, societyName, verificationRequired, onPaid }: {
  bill: any;
  owed: number;
  upiId: string;
  societyName: string;
  verificationRequired: boolean;
  onPaid: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [showUpi, setShowUpi] = useState(false);
  const period = bill.billingPeriod;
  const isPaid = bill.isPaid;
  const pending = parseDecimalLike(bill.pendingAmount);
  const hasPending = pending > 0;

  return (
    <div className={cn(
      'rounded-xl border bg-white shadow-sm overflow-hidden',
      isPaid ? 'border-green-200' : hasPending ? 'border-amber-200' : 'border-slate-200',
    )}>
      {/* Header */}
      <div
        className="flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-slate-50 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-3">
          <div className={cn(
            'flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full',
            isPaid ? 'bg-green-100' : hasPending ? 'bg-amber-100' : 'bg-slate-100',
          )}>
            {isPaid
              ? <CheckCircle2 size={18} className="text-green-600" />
              : hasPending
              ? <AlertCircle size={18} className="text-amber-600" />
              : <Clock size={18} className="text-slate-500" />}
          </div>
          <div>
            <p className="font-semibold text-slate-900">
              {period?.kind === 'OPENING'
                ? 'Opening balance'
                : period ? `${MONTH_NAMES[period.periodMonth]} ${period.periodYear}` : 'Maintenance Bill'}
            </p>
            <p className="text-xs text-slate-500">
              {period?.kind === 'OPENING'
                ? `Dues brought forward from the earlier records, up to ${formatDate(bill.dueDate)}`
                : `Invoice ${bill.invoiceNumber} · Due ${formatDate(bill.dueDate)}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-lg font-bold text-slate-900">{formatCurrency(bill.totalAmount)}</p>
            {hasPending && (
              <p className="text-xs text-amber-600 font-medium">
                {formatCurrency(pending)} pending
              </p>
            )}
            {isPaid && (
              <p className="text-xs text-green-600 font-medium">Fully paid</p>
            )}
          </div>
          {expanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
        </div>
      </div>

      {/* Expanded: line items */}
      {expanded && (
        <div className="border-t border-slate-100 px-5 py-4 space-y-4">
          {/* Bill breakdown */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Bill Breakdown</p>
            {bill.lineItems?.length > 0 ? (
              bill.lineItems.map((li: any) => (
                <div key={li.id} className="flex items-center justify-between text-sm">
                  <span className="text-slate-700">{li.componentName}</span>
                  <span className="font-medium text-slate-900">{formatCurrency(li.amount)}</span>
                </div>
              ))
            ) : (
              <>
                {parseDecimalLike(bill.baseAmount) > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-700">Maintenance</span>
                    <span className="font-medium">{formatCurrency(bill.baseAmount)}</span>
                  </div>
                )}
                {parseDecimalLike(bill.waterCharges) > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-700">Water Charges</span>
                    <span className="font-medium text-blue-700">{formatCurrency(bill.waterCharges)}</span>
                  </div>
                )}
                {parseDecimalLike(bill.lateFee) > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-700">Late Fee</span>
                    <span className="font-medium text-red-600">{formatCurrency(bill.lateFee)}</span>
                  </div>
                )}
              </>
            )}
            {bill.waterReading && (
              <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm space-y-0.5">
                <div className="flex justify-between"><span className="text-slate-600">Previous reading</span><span className="font-medium">{Math.round(bill.waterReading.openingReading * 1000) / 1000}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">Current reading</span><span className="font-medium">{Math.round(bill.waterReading.closingReading * 1000) / 1000}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">Units consumed</span><span className="font-medium">{Math.round(bill.waterReading.consumption * 1000) / 1000} {bill.waterReading.unit ?? 'KL'}</span></div>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold border-t border-slate-200 pt-1.5 mt-1.5">
              <span className="text-slate-900">Total</span>
              <span>{formatCurrency(bill.totalAmount)}</span>
            </div>
          </div>

          {/* Payment status */}
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payment Status</p>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Amount Paid</span>
              <span className="font-medium text-green-700">{formatCurrency(bill.paidAmount)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Balance Due</span>
              <span className={cn('font-semibold', hasPending ? 'text-red-600' : 'text-green-600')}>
                {formatCurrency(bill.pendingAmount)}
              </span>
            </div>
          </div>

          {/* Online payment, when the society has Razorpay switched on */}
          {hasPending && <PayOnlineCard bill={bill} owed={owed} onPaid={onPaid} />}

          {/* UPI Pay section (only for unpaid bills with UPI configured) */}
          {hasPending && upiId && (
            <>
              {!showUpi ? (
                <button
                  onClick={() => setShowUpi(true)}
                  className="flex items-center justify-center gap-2 w-full rounded-xl border-2 border-primary-300 bg-primary-50 text-primary-700 py-3 text-sm font-semibold hover:bg-primary-100 transition-colors"
                >
                  <Smartphone size={16} />
                  Pay ₹{owed.toLocaleString('en-IN')} via UPI
                </button>
              ) : (
                <UpiPayCard
                  bill={bill}
                  owed={owed}
                  upiId={upiId}
                  societyName={societyName}
                  verificationRequired={verificationRequired}
                  onPaid={onPaid}
                />
              )}
            </>
          )}

          {/* Print button */}
          <div className="flex justify-end">
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 hover:bg-slate-100 transition-colors"
            >
              <Download size={12} /> Download Receipt
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MyBillsPage() {
  const { user, activeMembership } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['my-bills'],
    queryFn: () => billingApi.getMyBills({ limit: 24 }).then((r: any) => r.data ?? r),
  });

  const { data: creditRaw } = useQuery({
    queryKey: ['my-credit'],
    queryFn: () => billingApi.getMyCredit().then((r: any) => r.data ?? r),
  });
  const creditBalance = parseDecimalLike(creditRaw?.balance ?? 0);
  const [payingAhead, setPayingAhead] = useState(false);

  const { data: configRaw } = useQuery({
    queryKey: ['society-config'],
    queryFn: () => societyApi.getConfig().then((r: any) => r.data ?? r),
  });

  const { data: societyRaw } = useQuery({
    queryKey: ['my-society'],
    queryFn: () => societyApi.getMySociety().then((r: any) => r.data ?? r),
  });

  const bills: any[] = Array.isArray(data) ? data : (data?.data ?? []);
  const totalPending = bills.reduce((s, b) => s + parseDecimalLike(b.pendingAmount), 0);
  const totalPaid = bills.reduce((s, b) => s + parseDecimalLike(b.paidAmount), 0);

  // Extract UPI config
  const upiId: string = (configRaw?.additionalConfig as any)?.upiId ?? '';
  const verificationRequired: boolean = configRaw?.paymentVerificationRequired !== false;
  const societyName: string = societyRaw?.displayName ?? societyRaw?.name ?? 'Society';

  return (
    <>
      <Header
        title="My Bills"
        subtitle={activeMembership?.flatNumber ? `Flat ${activeMembership.flatNumber}` : 'Your maintenance bills'}
      />
      <PageContainer className="space-y-6">
        {isLoading ? (
          <PageSpinner />
        ) : bills.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No bills yet"
            description="Your published maintenance bills will appear here."
          />
        ) : (
          <>
            {/* Summary */}
            <div className="grid grid-cols-2 gap-4">
              <Card padding="lg">
                <p className="text-xs uppercase tracking-wide text-slate-500">Total Pending</p>
                <p className={cn('mt-1 text-2xl font-bold', totalPending > 0 ? 'text-red-600' : 'text-green-600')}>
                  {formatCurrency(totalPending)}
                </p>
              </Card>
              <Card padding="lg">
                <p className="text-xs uppercase tracking-wide text-slate-500">Total Paid</p>
                <p className="mt-1 text-2xl font-bold text-green-600">{formatCurrency(totalPaid)}</p>
              </Card>
            </div>

            {/* Advance paid: what the flat holds, and a way to add to it */}
            {(creditBalance > 0 || (upiId && totalPending <= 0)) && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                {creditBalance > 0 && (
                  <p className="text-sm text-emerald-900">
                    <strong>Advance paid: {formatCurrency(creditBalance)}.</strong>{' '}
                    <span className="text-xs text-emerald-700">It is adjusted against your next bill when that is published.</span>
                  </p>
                )}
                {upiId && totalPending <= 0 && bills[0] && (
                  <div className={cn(creditBalance > 0 && 'mt-3')}>
                    {!payingAhead ? (
                      <button
                        onClick={() => setPayingAhead(true)}
                        className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        Pay in advance
                      </button>
                    ) : (
                      <UpiPayCard
                        bill={bills[0]}
                        owed={0}
                        upiId={upiId}
                        societyName={societyName}
                        verificationRequired={verificationRequired}
                        onPaid={() => { setPayingAhead(false); refetch(); queryClient.invalidateQueries({ queryKey: ['my-credit'] }); }}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* UPI hint if configured */}
            {upiId && totalPending > 0 && (
              <div className="flex items-start gap-3 rounded-xl border border-primary-200 bg-primary-50 px-4 py-3">
                <Smartphone size={16} className="text-primary-600 mt-0.5 flex-shrink-0" />
                <p className="text-xs text-primary-700">
                  <strong>Pay via UPI</strong> — Open any bill below, tap &quot;Pay via UPI&quot;, scan or open your UPI app, and enter the transaction ID to confirm.
                  {!verificationRequired && ' Payments are auto-confirmed instantly.'}
                </p>
              </div>
            )}

            {/* Bills */}
            <div className="space-y-3">
              {bills.map((bill) => (
                <BillCard
                  key={bill.id}
                  bill={bill}
                  owed={totalPending}
                  upiId={upiId}
                  societyName={societyName}
                  verificationRequired={verificationRequired}
                  onPaid={() => refetch()}
                />
              ))}
            </div>
          </>
        )}
      </PageContainer>
    </>
  );
}
