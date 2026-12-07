import apiClient from '@/api/client';
import { ApiResponse, PaginatedResponse, PaginationQuery } from '@/api/types';
import { BillingPeriod, MaintenanceBill } from '@/types/billing.types';
import { OpeningBalances, OpeningSaveResult } from '@/utils/openingBalances';
import { AdvanceCredits, DiscountType, FlatDiscount } from '@/utils/flatDiscounts';
import { BillReminder, ReminderTemplate } from '@/utils/reminders';

export const billingApi = {
  // ─── Admin: billing periods ────────────────────────────────────────────────

  // Admin/Accountant only — 403s for residents. Use listPublishedPeriods() below
  // for any screen a resident can reach.
  getBillingPeriods: async (query?: PaginationQuery & { status?: string }) => {
    const { data } = await apiClient.get<PaginatedResponse<BillingPeriod>>(
      '/billing/periods',
      { params: query },
    );
    return data;
  },

  // Resident-safe: only ever returns PUBLISHED periods, no role guard.
  listPublishedPeriods: async (): Promise<BillingPeriod[]> => {
    const { data } = await apiClient.get<ApiResponse<BillingPeriod[]>>('/billing/periods/published');
    return data.data ?? [];
  },

  // Returns the most recent non-closed billing period.
  getCurrentPeriod: async (): Promise<BillingPeriod | null> => {
    const { data } = await apiClient.get<PaginatedResponse<BillingPeriod>>(
      '/billing/periods',
      { params: { limit: 1, page: 1 } },
    );
    const periods = data.data ?? [];
    return periods.find((p) => p.status !== 'CLOSED') ?? periods[0] ?? null;
  },

  getBillingPeriod: async (id: string) => {
    const { data } = await apiClient.get<ApiResponse<BillingPeriod>>(`/billing/periods/${id}`);
    return data.data;
  },

  createBillingPeriod: async (payload: {
    periodYear: number;
    periodMonth: number;
    startDate: string;
    endDate: string;
    dueDate: string;
    notes?: string;
  }) => {
    const { data } = await apiClient.post<ApiResponse<BillingPeriod>>('/billing/periods', payload);
    return data.data;
  },

  generateBills: async (periodId: string) => {
    const { data } = await apiClient.post<ApiResponse<{ generated: number; errors: number }>>(
      `/billing/periods/${periodId}/generate`,
    );
    return data.data;
  },

  publishPeriod: async (periodId: string) => {
    const { data } = await apiClient.post<ApiResponse<BillingPeriod>>(
      `/billing/periods/${periodId}/publish`,
    );
    return data.data;
  },

  closePeriod: async (periodId: string) => {
    const { data } = await apiClient.post<ApiResponse<BillingPeriod>>(
      `/billing/periods/${periodId}/close`,
    );
    return data.data;
  },

  getBillsForPeriod: async (periodId: string, query?: PaginationQuery) => {
    const { data } = await apiClient.get<PaginatedResponse<MaintenanceBill>>(
      `/billing/periods/${periodId}/bills`,
      { params: query },
    );
    return data;
  },

  /** Every unpaid flat of a period: who to remind (the tenant, else the owner), their phone, and the message from the template. */
  getReminders: async (periodId: string): Promise<BillReminder[]> => {
    const { data } = await apiClient.get<ApiResponse<BillReminder[]>>(`/billing/periods/${periodId}/reminders`);
    return data.data ?? [];
  },

  /** An in-app and phone-alert reminder to every unpaid flat. */
  sendReminders: async (periodId: string) => {
    const { data } = await apiClient.post<ApiResponse<{ unpaid: number; sent: number; withoutResident: string[] }>>(
      `/billing/periods/${periodId}/remind`,
    );
    return data.data;
  },

  /**
   * Queue a WhatsApp reminder from the society's own linked number for every unpaid flat of a period, or only the given
   * bills. They go out in batches; nothing is sent from anyone's personal phone.
   */
  sendWhatsappReminders: async (periodId: string, billIds?: string[]) => {
    const { data } = await apiClient.post<
      ApiResponse<{ queued: number; alreadyQueued: number; withoutNumber: string[]; batches: number; batchSize: number; gapMinutes: number }>
    >(`/billing/periods/${periodId}/whatsapp-remind`, billIds ? { billIds } : {});
    return data.data;
  },

  /** The wording of the payment reminder: the one in use, the default, and the placeholders it may use. */
  getReminderTemplate: async (): Promise<ReminderTemplate> => {
    const { data } = await apiClient.get<ApiResponse<ReminderTemplate>>('/billing/reminder-template');
    return data.data;
  },

  getBill: async (billId: string) => {
    const { data } = await apiClient.get<ApiResponse<MaintenanceBill>>(`/billing/bills/${billId}`);
    return data.data;
  },

  /**
   * Admin/Accountant only, and only while the bill's period is DRAFT,
   * CALCULATED, REVIEW or PARTIALLY_PAID — the backend 403s on
   * CLOSED/PUBLISHED/PAID. Negative amount = discount, positive = surcharge.
   * `note` REPLACES the bill's notes field entirely (confirmed from source —
   * it's `notes: note`, not an append), so the caller must pre-fill it with
   * the bill's current notes to avoid silently destroying context set via
   * the separate per-flat notes editor on the Maintenance Sheet, which
   * writes the same column.
   */
  adjustBill: async (billId: string, amount: number, note: string) => {
    const { data } = await apiClient.patch<ApiResponse<MaintenanceBill>>(
      `/billing/bills/${billId}/adjust`,
      { adjustment: amount, note },
    );
    return data.data;
  },

  // ─── Admin: opening balances (dues carried over from paper or Excel) ───────

  getOpeningBalances: async (): Promise<OpeningBalances> => {
    const { data } = await apiClient.get<ApiResponse<OpeningBalances>>('/billing/opening-balances');
    return data.data;
  },

  /** Save opening balances, or with dryRun only check them. An amount of 0 removes one nobody has paid against. */
  saveOpeningBalances: async (body: {
    asOfDate: string;
    rows: { flatCode: string; amount: number; note?: string }[];
    dryRun?: boolean;
  }): Promise<OpeningSaveResult> => {
    const { data } = await apiClient.post<ApiResponse<OpeningSaveResult>>('/billing/opening-balances', body);
    return data.data;
  },

  /** Admin only: correct an opening balance a payment has touched. Paid money above the new amount becomes the flat's advance. */
  correctOpeningBalance: async (flatId: string, body: { amount: number; reason: string }) => {
    const { data } = await apiClient.post<ApiResponse<{ flatCode: string; previous: string; amount: string; movedToAdvance: string }>>(
      `/billing/opening-balances/${flatId}/correct`,
      body,
    );
    return data.data;
  },

  // ─── Admin: standing discounts for a flat ─────────────────────────────────

  listFlatDiscounts: async (): Promise<FlatDiscount[]> => {
    const { data } = await apiClient.get<ApiResponse<FlatDiscount[]>>('/billing/flat-discounts');
    return data.data ?? [];
  },
  createFlatDiscount: async (body: {
    flatId: string;
    type: DiscountType;
    value: number;
    reason: string;
    effectiveFrom: string;
    effectiveTo?: string | null;
  }) => {
    const { data } = await apiClient.post('/billing/flat-discounts', body);
    return data;
  },
  updateFlatDiscount: async (id: string, body: { isActive?: boolean }) => {
    const { data } = await apiClient.patch(`/billing/flat-discounts/${id}`, body);
    return data;
  },
  deleteFlatDiscount: async (id: string) => {
    await apiClient.delete(`/billing/flat-discounts/${id}`);
  },

  // ─── Admin: advance credit held by flats, and refunding it ─────────────────

  listAdvanceCredits: async (): Promise<AdvanceCredits> => {
    const { data } = await apiClient.get<ApiResponse<AdvanceCredits>>('/billing/advance-credits');
    return data.data;
  },
  /** Admin only. Pays a flat's advance back out of an account. */
  refundAdvance: async (body: { flatId: string; amount: number; accountId: string; reason: string; referenceNumber?: string }) => {
    const { data } = await apiClient.post<ApiResponse<{ flatCode: string; refunded: string; remaining: string }>>('/billing/advance-credits/refund', body);
    return data.data;
  },

  /** Admin only: take the late fine off one bill, with a reason that is kept in the audit trail. */
  waiveLateFee: async (billId: string, reason: string) => {
    const { data } = await apiClient.post(`/billing/bills/${billId}/waive-late-fee`, { reason });
    return data;
  },

  // ─── Admin: dashboard summary ──────────────────────────────────────────────

  /**
   * The headline figures for one billing month. With no month given it is the phone's calendar month, but the dashboard
   * passes the billing period being looked at: on the 1st of a new month that month has no bills yet, so asking for the
   * calendar month showed every figure as zero while the latest published period (the one in use) was the previous month.
   */
  getDashboardSummary: async (period?: { year: number; month: number }) => {
    const now = new Date();
    const currentYear = period?.year ?? now.getFullYear();
    const currentMonth = period?.month ?? now.getMonth() + 1;
    // Built from the parts, not toISOString(): local midnight converted to UTC lands on the day before in India.
    const pad = (n: number) => String(n).padStart(2, '0');
    const monthStart = `${currentYear}-${pad(currentMonth)}-01`;
    const today = `${currentYear}-${pad(currentMonth)}-${pad(new Date(currentYear, currentMonth, 0).getDate())}`;

    const [collectionRes, accountsRes, pendingRes, expenseRes, fundsRes] = await Promise.all([
      apiClient
        .get<ApiResponse<{
          totalBilled: string;
          totalCollected: string;
          totalPending: string;
          collectionRate: string;
        }>>('/reports/collection-summary', {
          params: { year: currentYear, month: currentMonth },
        })
        .catch(() => null),
      apiClient
        .get<ApiResponse<Array<{ id: string; name: string; accountType: string; currentBalance: string }>>>(
          '/reports/account-balances',
        )
        .catch(() => null),
      apiClient
        .get<PaginatedResponse<{ id: string }>>('/payments', {
          params: { status: 'PENDING', limit: 1 },
        })
        .catch(() => null),
      // totalExpenses used to be hardcoded to '0' here — the tile always
      // read zero regardless of real spending. expense-summary already
      // exists and is exactly this month-to-date total.
      apiClient
        .get<ApiResponse<{ byCategory: Array<{ category: string; total: number }>; total: number }>>(
          '/reports/expense-summary',
          { params: { fromDate: monthStart, toDate: today } },
        )
        .catch(() => null),
      // The corpus is kept as a Fund (Accounts & Funds), not as a bank account named "corpus".
      apiClient
        .get<ApiResponse<Array<{ name: string; currentBalance: string }>>>('/funds')
        .catch(() => null),
    ]);

    const funds = fundsRes?.data?.data ?? [];
    const corpusFunds = funds.filter((f) => f.name?.toLowerCase().includes('corpus'));
    const corpusFromFunds = corpusFunds.reduce((sum, f) => sum + Number(f.currentBalance ?? 0), 0);
    const collection = collectionRes?.data?.data;
    const accounts = accountsRes?.data?.data ?? [];
    const pendingApprovals = pendingRes?.data?.meta?.total ?? 0;
    const totalExpenses = expenseRes?.data?.data?.total ?? 0;

    const bankAccount =
      accounts.find((a) => a.accountType === 'CURRENT' || a.accountType === 'SAVINGS') ??
      accounts[0];
    const corpusAccount = accounts.find((a) =>
      a.name?.toLowerCase().includes('corpus'),
    );

    return {
      totalBilled: collection?.totalBilled ?? '0',
      totalCollected: collection?.totalCollected ?? '0',
      totalOutstanding: collection?.totalPending ?? '0',
      totalExpenses: String(totalExpenses),
      accountBalance: bankAccount?.currentBalance ?? '0',
      corpusBalance: corpusFunds.length > 0 ? String(corpusFromFunds) : (corpusAccount?.currentBalance ?? '0'),
      pendingApprovals,
    };
  },

  // ─── Resident: my bills ────────────────────────────────────────────────────

  getMyBills: async (query?: PaginationQuery) => {
    const { data } = await apiClient.get<PaginatedResponse<MaintenanceBill>>(
      '/billing/my-bills',
      { params: query },
    );
    return data;
  },

  /** What this flat has paid ahead (advance credit), and its recent movements. */
  getMyCredit: async () => {
    const { data } = await apiClient.get<ApiResponse<{ balance: string; entries: Array<{ id: string; amount: string; kind: string; createdAt: string }> }>>(
      '/billing/my-credit',
    );
    return data.data;
  },

  // Returns the most recent unpaid published bill for the resident.
  getMyCurrentBill: async (): Promise<MaintenanceBill | null> => {
    const { data } = await apiClient.get<PaginatedResponse<MaintenanceBill>>(
      '/billing/my-bills',
      { params: { limit: 5, page: 1 } },
    );
    const bills = data.data ?? [];
    return bills.find((b) => b.isPublished && !b.isPaid) ?? bills[0] ?? null;
  },

  getMyBill: async (billId: string) => {
    const { data } = await apiClient.get<ApiResponse<MaintenanceBill>>(
      `/billing/my-bills/${billId}`,
    );
    return data.data;
  },

  /**
   * Resident: preview the flat's bill for a period that's been calculated
   * but not yet published. Returns null when there's nothing to preview
   * (no CALCULATED/REVIEW period, or the resident has no flat).
   */
  previewMyBill: async (): Promise<(MaintenanceBill & { periodStatus: string; isPreview: true }) | null> => {
    const { data } = await apiClient.get<ApiResponse<(MaintenanceBill & { periodStatus: string; isPreview: true }) | null>>(
      '/billing/my-bills/preview',
    );
    return data.data ?? null;
  },
};
