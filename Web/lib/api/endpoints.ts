import { api } from './client';
import type {
  DashboardSummary,
  BillingPeriod,
  MaintenanceBill,
  Payment,
  Expense,
  Announcement,
  PaginatedResponse,
} from '@/lib/types';
import type { Amenity, AmenityBooking, AmenityPayload } from '@/lib/amenities';
import type { Branding } from '@/lib/branding';
import type { VisitorEntryStatus, VisitorLogEntry, VisitorPolicy, VisitorType } from '@/lib/visitors';
import type { ParcelLogEntry, ParcelStatus } from '@/lib/parcels';
import type { HelperRow, HelperStatus, HelperVisitRow } from '@/lib/helpers';
import type { SlotFor, SlotRow, SlotStatus, VehicleRow } from '@/lib/vehicles';
import type { AttendanceStatus, DayRow, MonthDay, RosterRow, Shift, SummaryRow } from '@/lib/attendance';
import type { OpeningBalances, OpeningInputRow, OpeningSaveResult } from '@/lib/openingBalances';
import type { AdvanceCredits, FlatDiscount, FlatDiscountInput } from '@/lib/flatDiscounts';
import type { OnlineGateway, OnlineOrder, OnlineRecent } from '@/lib/onlinePayments';
import type { UtilityConnection, UtilityProvider } from '@/lib/utilities';
import type { BillReminder, ReminderTemplate, WhatsappCloud, WhatsappConnection, WhatsappGatewayView, WhatsappMessageRow, WhatsappSessionsOverview, WhatsappStatus } from '@/lib/reminders';

// Dashboard — composites several report endpoints
export const dashboardApi = {
  getSummary: async (): Promise<{ data: DashboardSummary }> => {
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth() + 1;
    const [collectionRes, accountsRes, pendingRes, statsRes, fundsRes] = await Promise.all([
      api.get('/reports/collection-summary', { params: { year: currentYear, month: currentMonth } }).catch(() => ({ data: null })),
      api.get('/reports/account-balances').catch(() => ({ data: [] })),
      api.get('/payments', { params: { status: 'PENDING', limit: 1 } }).catch(() => ({ data: null })),
      api.get('/societies/my/stats').catch(() => ({ data: null })),
      // The corpus is kept as a Fund (Accounts & Funds), not as a bank account named "corpus".
      api.get('/funds').catch(() => ({ data: [] })),
    ]);
    const collection = collectionRes.data;
    const accounts: any[] = accountsRes.data ?? [];
    const pendingPayments = (pendingRes.data as any)?.meta?.total ?? 0;
    const stats = statsRes.data as any;
    const bankAccount = accounts.find((a: any) => a.accountType === 'CURRENT' || a.accountType === 'SAVINGS') ?? accounts[0];
    const funds: any[] = Array.isArray(fundsRes.data) ? fundsRes.data : ((fundsRes.data as any)?.data ?? []);
    const corpusFunds = funds.filter((f: any) => f.name?.toLowerCase().includes('corpus'));
    const corpusFromFunds = corpusFunds.reduce((sum: number, f: any) => sum + Number(f.currentBalance ?? 0), 0);
    const corpusAccount = accounts.find((a: any) => a.name?.toLowerCase().includes('corpus'));
    return {
      data: {
        totalBilled: collection?.totalBilled ?? '0',
        totalCollected: collection?.totalCollected ?? '0',
        totalOutstanding: collection?.totalPending ?? '0',
        totalExpenses: '0',
        accountBalance: bankAccount?.currentBalance ?? '0',
        corpusBalance: corpusFunds.length > 0 ? String(corpusFromFunds) : (corpusAccount?.currentBalance ?? '0'),
        pendingApprovals: pendingPayments,
        buildings: stats?.buildings ?? 0,
        flats: stats?.flats ?? 0,
        members: stats?.members ?? 0,
      },
    };
  },
};

// Billing periods
export const billingApi = {
  listPeriods: (params?: Record<string, unknown>): Promise<{ data: PaginatedResponse<BillingPeriod> }> =>
    api.get('/billing/periods', { params }),

  getPeriod: (id: string): Promise<{ data: BillingPeriod }> =>
    api.get(`/billing/periods/${id}`),

  createPeriod: (data: unknown): Promise<{ data: BillingPeriod }> =>
    api.post('/billing/periods', data),

  deletePeriod: (periodId: string): Promise<{ data: { success: boolean } }> =>
    api.delete(`/billing/periods/${periodId}`),

  /** Add the late fine to every bill past its due date and grace days (the server also does this hourly). */
  applyLateFees: (): Promise<{ data: { applied: number; total: string } }> => api.post('/billing/late-fees/apply'),

  /** Waive one bill's late fine (admin only). */
  waiveLateFee: (billId: string, reason: string) => api.post(`/billing/bills/${billId}/waive-late-fee`, { reason }),

  generateBills: (periodId: string): Promise<{ data: { generated: number; errors: number } }> =>
    api.post(`/billing/periods/${periodId}/generate`),

  /** Correct the due date; late fines charged against the old one are removed. */
  changeDueDate: (periodId: string, dueDate: string): Promise<{ data: { finesRemoved: number; finesKept: number } }> =>
    api.patch(`/billing/periods/${periodId}/due-date`, { dueDate }),

  publishPeriod: (periodId: string): Promise<{ data: BillingPeriod }> =>
    api.post(`/billing/periods/${periodId}/publish`),

  closePeriod: (periodId: string): Promise<{ data: BillingPeriod }> =>
    api.post(`/billing/periods/${periodId}/close`),

  // Bills within a period
  listBills: (periodId: string, params?: Record<string, unknown>): Promise<{ data: PaginatedResponse<MaintenanceBill> }> =>
    api.get(`/billing/periods/${periodId}/bills`, { params }),

  getBill: (billId: string): Promise<{ data: MaintenanceBill }> =>
    api.get(`/billing/bills/${billId}`),

  /** Every unpaid flat of a period: who to remind (the tenant, else the owner), their phone, and the message from the template. */
  getReminders: (periodId: string): Promise<{ data: BillReminder[] }> =>
    api.get(`/billing/periods/${periodId}/reminders`),

  /** An in-app and phone-alert reminder to every unpaid flat. */
  sendReminders: (periodId: string): Promise<{ data: { unpaid: number; sent: number; withoutResident: string[] } }> =>
    api.post(`/billing/periods/${periodId}/remind`),

  /**
   * Queue a WhatsApp reminder from the society's own linked number for every unpaid flat of a period, or only the given
   * bills. They go out in batches; nothing is sent from anyone's personal phone.
   */
  sendWhatsappReminders: (
    periodId: string,
    billIds?: string[],
  ): Promise<{ data: { queued: number; alreadyQueued: number; withoutNumber: string[]; batches: number; batchSize: number; gapMinutes: number } }> =>
    api.post(`/billing/periods/${periodId}/whatsapp-remind`, billIds ? { billIds } : {}),

  /** The wording of the payment reminder: the one in use, the default, and the placeholders it may use. */
  getReminderTemplate: (): Promise<{ data: ReminderTemplate }> => api.get('/billing/reminder-template'),

  // Full period report for PDF / holistic view (admin)
  getPeriodReport: (periodId: string) => api.get(`/billing/periods/${periodId}/report`),

  // Comprehensive monthly statement: general maintenance + water readings + arrears + total payable
  getPeriodStatement: (periodId: string) => api.get(`/billing/periods/${periodId}/statement`),

  // Published periods list — accessible to all society members (no admin role required)
  listPublishedPeriods: () => api.get('/billing/periods/published'),

  // Resident: view own bills
  getMyBills: (params?: Record<string, unknown>) => api.get('/billing/my-bills', { params }),
  getMyBill: (billId: string) => api.get(`/billing/my-bills/${billId}`),
  /** What this flat has paid ahead (advance credit), and its recent movements. */
  getMyCredit: (): Promise<{ data: { balance: string; entries: Array<{ id: string; amount: string; kind: string; createdAt: string }> } }> =>
    api.get('/billing/my-credit'),

  // Admin: update per-flat note on a bill (visible to all members on the statement)
  updateBillNotes: (billId: string, notes: string) =>
    api.patch(`/billing/bills/${billId}/notes`, { notes }),

  /** Every flat with the dues it carried over from before NG Home. */
  getOpeningBalances: (): Promise<{ data: OpeningBalances }> => api.get('/billing/opening-balances'),
  /** Save opening balances, or with dryRun check them and say what would happen. An amount of 0 removes one. */
  saveOpeningBalances: (body: {
    asOfDate: string;
    rows: OpeningInputRow[];
    dryRun?: boolean;
  }): Promise<{ data: OpeningSaveResult }> => api.post('/billing/opening-balances', body),
  /** Admin only: correct an opening balance a payment has touched. Paid money above the new amount becomes the flat's advance. */
  correctOpeningBalance: (flatId: string, body: { amount: number; reason: string }) =>
    api.post(`/billing/opening-balances/${flatId}/correct`, body),

  // Standing discounts for a flat
  listFlatDiscounts: (): Promise<{ data: FlatDiscount[] }> => api.get('/billing/flat-discounts'),
  createFlatDiscount: (body: FlatDiscountInput) => api.post('/billing/flat-discounts', body),
  updateFlatDiscount: (id: string, body: Partial<FlatDiscountInput> & { isActive?: boolean }) => api.patch(`/billing/flat-discounts/${id}`, body),
  deleteFlatDiscount: (id: string) => api.delete(`/billing/flat-discounts/${id}`),

  // Advance credit held by flats, and refunding it (admin only)
  listAdvanceCredits: (): Promise<{ data: AdvanceCredits }> => api.get('/billing/advance-credits'),
  refundAdvance: (body: { flatId: string; amount: number; accountId: string; reason: string; referenceNumber?: string }) =>
    api.post('/billing/advance-credits/refund', body),
};

// Billing rules
export const billingRulesApi = {
  list: () => api.get('/billing-rules'),
  create: (data: unknown) => api.post('/billing-rules', data),
  update: (id: string, data: unknown) => api.patch(`/billing-rules/${id}`, data),
  toggle: (id: string, isActive: boolean) => api.patch(`/billing-rules/${id}/toggle`, { isActive }),
  delete: (id: string) => api.delete(`/billing-rules/${id}`),
};

// WhatsApp automation (bill published, reminders, late fine, payment received)
export const whatsappApi = {
  status: (): Promise<{ data: WhatsappStatus }> => api.get('/whatsapp/status'),
  /** This society's own number: linked or not, and the QR code to scan while it is being linked. */
  connection: (): Promise<{ data: WhatsappConnection }> => api.get('/whatsapp/connection'),
  /** Starts linking this society's number: creates its own session and starts it, so a QR code appears (admin only). */
  connect: (): Promise<{ data: WhatsappConnection }> => api.post('/whatsapp/connect'),
  /** Unlinks this society's number (admin only). */
  disconnect: (): Promise<{ data: WhatsappConnection }> => api.post('/whatsapp/disconnect'),
  /** This society's own Meta WhatsApp Business account: connected or not, and the state of its message templates. */
  cloud: (): Promise<{ data: WhatsappCloud }> => api.get('/whatsapp/cloud'),
  /** Connects the society's Meta account (checked with Meta first) and sends through it. A blank token keeps the saved one (admin only). */
  connectCloud: (body: { phoneNumberId: string; accessToken?: string; wabaId?: string }): Promise<{ data: WhatsappCloud }> => api.put('/whatsapp/cloud', body),
  disconnectCloud: (): Promise<{ data: WhatsappCloud }> => api.delete('/whatsapp/cloud'),
  /** Submits NG Home's message templates to Meta for approval (admin only). */
  submitCloudTemplates: (): Promise<{ data: WhatsappCloud & { submitted: string[]; failed: { name: string; error: string }[] } }> => api.post('/whatsapp/cloud/templates'),
  /** Chooses how messages are sent: a linked number or the Meta account (admin only). */
  setProvider: (provider: 'OPENWA' | 'CLOUD'): Promise<{ data: WhatsappCloud }> => api.put('/whatsapp/provider', { provider }),
  messages: (limit = 30): Promise<{ data: WhatsappMessageRow[] }> => api.get('/whatsapp/messages', { params: { limit } }),
  /** Sends one message to a number to prove the connection works (admin only). */
  test: (phone: string): Promise<{ data: { sent: boolean; error?: string } }> => api.post('/whatsapp/test', { phone }),
};

// Payments
export const paymentsApi = {
  list: (params?: Record<string, unknown>): Promise<{ data: PaginatedResponse<Payment> }> =>
    api.get('/payments', { params }),

  get: (id: string): Promise<{ data: Payment }> =>
    api.get(`/payments/${id}`),

  /** The admin or accountant records that a flat has paid (cash, cheque, transfer) and settles its bill in one step. */
  record: (data: {
    maintenanceBillId: string; accountId: string; amount: number; paymentDate: string; paymentMethod: string;
    referenceNumber?: string; utrNumber?: string; notes?: string;
  }): Promise<{ data: Payment }> => api.post('/payments/record', data),

  // accountId: ID of the society account to credit; fetch via reportsApi.accountBalances() first
  approve: (id: string, accountId: string, notes?: string): Promise<{ data: Payment }> =>
    api.post(`/payments/${id}/approve`, { accountId, notes }),

  reject: (id: string, reason: string): Promise<{ data: Payment }> =>
    api.post(`/payments/${id}/reject`, { reason }),
};

// A flat's electricity connection and its monthly reminder (residents only; no bill is fetched, nothing is paid here)
export const utilitiesApi = {
  providers: (): Promise<{ data: { electricity: UtilityProvider[]; defaultReminderDay: number } }> => api.get('/utility-connections/providers'),
  mine: (): Promise<{ data: UtilityConnection[] }> => api.get('/utility-connections'),
  create: (data: Record<string, unknown>): Promise<{ data: UtilityConnection }> => api.post('/utility-connections', data),
  update: (id: string, data: Record<string, unknown>): Promise<{ data: UtilityConnection }> => api.patch(`/utility-connections/${id}`, data),
  remove: (id: string): Promise<unknown> => api.delete(`/utility-connections/${id}`),
};

// Online payments through the society's own Razorpay account
export const onlinePaymentsApi = {
  /** The society's Razorpay connection (admin or accountant); never the secret. */
  config: (): Promise<{ data: OnlineGateway }> => api.get('/online-payments/config'),
  /** Connect or update it (admin only). The keys are checked with Razorpay first. A blank secret keeps the saved one. */
  save: (data: { keyId: string; keySecret?: string; settlementAccountId: string; enabled: boolean }): Promise<{ data: OnlineGateway }> =>
    api.put('/online-payments/config', data),
  disconnect: (): Promise<{ data: OnlineGateway }> => api.delete('/online-payments/config'),
  recent: (): Promise<{ data: OnlineRecent[] }> => api.get('/online-payments/recent'),
  /** Whether residents are offered "Pay online". */
  available: (): Promise<{ data: { enabled: boolean } }> => api.get('/online-payments/available'),
  /** Resident: start a payment for one of their bills; returns the Razorpay page to open. */
  start: (data: { maintenanceBillId: string; amount: string }): Promise<{ data: OnlineOrder }> => api.post('/online-payments/start', data),
  status: (id: string): Promise<{ data: OnlineOrder }> => api.get(`/online-payments/${id}/status`),
};

// Expenses
export const expensesApi = {
  list: (params?: Record<string, unknown>): Promise<{ data: PaginatedResponse<Expense> }> =>
    api.get('/expenses', { params }),

  get: (id: string): Promise<{ data: Expense }> =>
    api.get(`/expenses/${id}`),

  create: (data: unknown): Promise<{ data: Expense }> =>
    api.post('/expenses', data),

  update: (id: string, data: unknown): Promise<{ data: Expense }> =>
    api.patch(`/expenses/${id}`, data),

  approve: (id: string) => api.post(`/expenses/${id}/approve`),
  reject: (id: string, reason: string) =>
    api.post(`/expenses/${id}/reject`, { reason }),

  /** Settles an approved expense from a bank account. This is the only thing
   *  that debits Account.currentBalance for an expense — until it runs, the
   *  money is committed but the balance still shows it as available. */
  markPaid: (id: string, accountId: string, fundId?: string | null) =>
    api.post(`/expenses/${id}/mark-paid`, { accountId, ...(fundId !== undefined ? { fundId } : {}) }),

  /** Every correction made to an expense: what changed, who, when and the comment. Newest first. */
  history: (id: string) => api.get(`/expenses/${id}/history`),
};

// Reports
export const reportsApi = {
  outstandingDues: (params?: Record<string, unknown>) =>
    api.get('/reports/outstanding-dues', { params }),

  collectionSummary: (params?: Record<string, unknown>) =>
    api.get('/reports/collection-summary', { params }),

  expenseSummary: (params?: Record<string, unknown>) =>
    api.get('/reports/expense-summary', { params }),

  accountBalances: () => api.get('/reports/account-balances'),
};

// Community
export const communityApi = {
  listAnnouncements: (params?: Record<string, unknown>): Promise<{ data: PaginatedResponse<Announcement> }> =>
    api.get('/announcements', { params }),

  createAnnouncement: (data: unknown): Promise<{ data: Announcement }> =>
    api.post('/announcements', data),

  updateAnnouncement: (id: string, data: unknown): Promise<{ data: Announcement }> =>
    api.patch(`/announcements/${id}`, data),

  deleteAnnouncement: (id: string) =>
    api.delete(`/announcements/${id}`),

  /** Rescues announcements saved before isPublished was sent on create —
   *  those are invisible to residents until this is called. */
  publishAnnouncement: (id: string) =>
    api.post(`/announcements/${id}/publish`),
};

// Society / admin
export const societyApi = {
  // Returns { user, memberships } from the auth profile endpoint
  memberships: () => api.get('/auth/me'),
  residents: (params?: Record<string, unknown>) => api.get('/users/society', { params }),

  // Society details & config
  getMySociety: () => api.get('/societies/my'),
  updateMySociety: (data: {
    name?: string; displayName?: string; address?: string;
    city?: string; state?: string; pincode?: string; email?: string; phone?: string;
  }) => api.patch('/societies/my', data),
  getConfig: () => api.get('/societies/my/config'),
  /** Which parts of the app this society uses (every feature, true or false). Any member can read it. */
  getFeatures: (): Promise<{ data: { features: import('@/lib/features').Features } }> => api.get('/societies/my/features'),
  /** Switches parts of the app on or off. Only the names sent change. Admin only. */
  setFeatures: (patch: Partial<import('@/lib/features').Features>) => api.patch('/societies/my/config', { features: patch }),
  updateConfig: (data: {
    currency?: string; billingCycle?: string; billingDueDay?: number;
    financialYearStartMonth?: number; gracePeriodDays?: number;
    lateFeeType?: string; lateFeeValue?: number; lateFeeMaxAmount?: number;
    invoicePrefix?: string; paymentVerificationRequired?: boolean;
    allowPaymentProofUpload?: boolean;
    showAccountBalancesToResidents?: boolean; showExpensesToResidents?: boolean; showCollectionToResidents?: boolean;
    publishStatementToResidents?: boolean; publishMeetingMinutes?: boolean;
    upiId?: string;
    /** The wording of the WhatsApp payment reminder; empty goes back to the default. */
    reminderTemplate?: string;
    /** Send bill, reminder, late-fine and payment-received messages on WhatsApp automatically. */
    whatsappEnabled?: boolean;
    /** Days of the month (1–28) reminders go out on. */
    whatsappReminderDays?: number[];
  }) => api.patch('/societies/my/config', data),

  // Buildings
  buildings: (params?: Record<string, unknown>) => api.get('/buildings', { params }),
  createBuilding: (data: { name: string; code?: string; description?: string; totalFloors?: number }) =>
    api.post('/buildings', data),
  updateBuilding: (id: string, data: unknown) => api.patch(`/buildings/${id}`, data),
  deleteBuilding: (id: string) => api.delete(`/buildings/${id}`),

  // Flats
  flats: (params?: Record<string, unknown>) => api.get('/flats', { params }),
  createFlat: (data: {
    buildingId: string;
    unitNumber: string;
    flatCode: string;
    floorId?: string;
    area?: number;
    bedrooms?: number;
    bathrooms?: number;
    category?: string;
    status?: string;
    ownershipType?: string;
    parkingSlots?: number;
  }) => api.post('/flats', data),
  bulkCreateFlats: (flats: Array<{
    buildingId: string;
    unitNumber: string;
    flatCode: string;
    area?: number;
    bedrooms?: number;
    bathrooms?: number;
    category?: string;
    status?: string;
    ownershipType?: string;
    parkingSlots?: number;
  }>): Promise<{ data: {
    createdCount: number;
    failedCount: number;
    created: { row: number; flatCode: string }[];
    failed: { row: number; flatCode?: string; error: string }[];
  } }> => api.post('/flats/bulk', { flats }),
  updateFlat: (id: string, data: unknown) => api.patch(`/flats/${id}`, data),
  deleteFlat: (id: string) => api.delete(`/flats/${id}`),

  stats: () => api.get('/societies/my/stats'),

  // Member management
  removeMember: (userId: string) => api.delete(`/users/society/${userId}/remove`),

  /** People this society removed whose accounts still exist (they still hold their email and phone). */
  removedMembers: (): Promise<{ data: RemovedMember[] }> => api.get('/users/society/removed'),
  /** What deleting this member's account would remove, and anything that stops it. */
  memberDeletionPreview: (userId: string): Promise<{ data: PlatformUserDeletionPreview }> =>
    api.get(`/users/society/${userId}/deletion-preview`),
  /** Permanent delete of a member's account. `confirmEmail` is checked again on the server. No undo. */
  deleteMember: (userId: string, confirmEmail: string): Promise<{ data: { id: string; name: string; email: string } }> =>
    api.post(`/users/society/${userId}/delete`, { confirmEmail }),

  // Edit a resident's profile info (admin only — PATCH /users/:id)
  /** Gives an admin, committee member or other flat-less member a flat. Updates their one membership. */
  assignFlat: (userId: string, flatId: string) => api.patch(`/users/society/${userId}/flat`, { flatId }),
  updateUser: (userId: string, data: { firstName?: string; lastName?: string; phone?: string }) =>
    api.patch(`/users/${userId}`, data),

  // Resident invite / join code (admin only)
  getJoinCode: (): Promise<{ data: { joinCode: string; generatedAt: string | null } }> =>
    api.get('/societies/my/join-code'),
  regenerateJoinCode: (): Promise<{ data: { joinCode: string; generatedAt: string } }> =>
    api.patch('/societies/my/regenerate-join-code'),

  // Resident-facing financial transparency — every figure gated
  // server-side by its own show*ToResidents flag, so this is safe to call
  // regardless of what the admin has actually turned on; matches the
  // mobile Society Finances screen.
  getFinancialSummary: (): Promise<{ data: {
    showBalances: boolean;
    showExpenses: boolean;
    totalBalance: number | null;
    /** True when the corpus and bank balance are withheld because the viewer is a tenant. */
    ownersOnlyHidden?: boolean;
    monthlyExpenses: number | null;
    byCategory: Array<{ category: string; total: number }> | null;
  } }> => api.get('/societies/my/financial-summary'),

  // Pending join approvals — a flat already had an active resident when
  // this person joined via invite code (AuthService.joinSociety), so the
  // membership is parked PENDING until an admin approves or rejects it.
  pendingApprovals: (): Promise<{ data: Array<{
    id: string;
    joinedAt: string;
    user: { id: string; firstName: string; lastName: string; email: string; phone: string | null };
    flat: { id: string; flatCode: string; unitNumber: string; building: { name: string } | null } | null;
    /** What they said when they joined — the admin can change it afterwards. */
    residencyType?: 'OWNER' | 'TENANT';
  }> }> => api.get('/users/society/pending'),
  /** Mark a resident as owner or tenant (admin). Tenants do not see the corpus or bank balances. */
  setResidency: (userId: string, residencyType: 'OWNER' | 'TENANT', flatId?: string) =>
    api.patch(`/users/society/${userId}/residency`, { residencyType, flatId }),
  approvePending: (membershipId: string) => api.post(`/users/society/pending/${membershipId}/approve`),
  rejectPending: (membershipId: string) => api.post(`/users/society/pending/${membershipId}/reject`),
};

/** A flat nobody has registered on, and the contact the admin saved for it. */
export interface UnregisteredFlat {
  flatId: string;
  flatCode: string;
  buildingName: string | null;
  contact: { firstName: string; lastName: string; phone: string; residencyType: 'OWNER' | 'TENANT' } | null;
  inviteUrl: string | null;
  inviteMessage: string | null;
}

export const flatContactsApi = {
  list: (): Promise<{ data: UnregisteredFlat[] }> => api.get('/flat-contacts'),
  save: (flatId: string, data: { firstName: string; lastName?: string; phone: string; residencyType: 'OWNER' | 'TENANT' }) =>
    api.put(`/flat-contacts/${flatId}`, data),
  remove: (flatId: string) => api.delete(`/flat-contacts/${flatId}`),
};

// Water billing
export const waterApi = {
  listConfigs: () => api.get('/water/configs'),
  createConfig: (data: unknown) => api.post('/water/configs', data),
  listReadings: (params?: Record<string, unknown>) => api.get('/water/readings', { params }),

  // Society Allocation: batch enter readings + composite costs for a period
  allocatePeriodCosts: (
    periodId: string,
    data: {
      readingDate: string;
      municipalWaterBill: number;
      tankerCost: number;
      commonElectricityBill: number;
      electricityWaterPercent: number;
      /** Omit to use the saved limit; an object applies and saves a new one; null switches it off. */
      usageLimit?: { limitUnits: number; mode: 'PERCENT' | 'PER_UNIT' | 'ONE_TIME'; value: number } | null;
      readings: { flatId: string; openingReading: number; closingReading: number; notes?: string }[];
    },
  ) => api.post(`/water/periods/${periodId}/allocate`, data),

  getPeriodSummary: (periodId: string) => api.get(`/water/periods/${periodId}/summary`),

  /** The charge for heavy water use: the limit per flat and what is charged above it, or null for none. */
  getUsageLimit: () => api.get('/water/usage-limit'),
  /** Sets it (applies from the next calculation), or with null switches it off. Admin only. */
  setUsageLimit: (usageLimit: { limitUnits: number; mode: 'PERCENT' | 'PER_UNIT' | 'ONE_TIME'; value: number } | null) =>
    api.put('/water/usage-limit', { usageLimit }),
};

// Billing period report (all bills + line items)
export const billingReportApi = {
  getPeriodReport: (periodId: string) => api.get(`/billing/periods/${periodId}/report`),
};

// Notifications
export interface NotificationRow {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  type: string | null;
  createdAt: string;
}

interface NotificationRecordRow {
  id: string;
  createdAt: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'READ';
  readAt: string | null;
  notification: { id: string; title: string; body: string; type: string } | null;
}

export const notificationsApi = {
  /**
   * GET /notifications/my's service returns `{ data, total }`, not
   * `{ data, meta }` — the global TransformInterceptor only unwraps a
   * service's return value in place when it sees BOTH keys, so this one
   * falls through to its default and gets wrapped a second time:
   * `{ success, data: { data: [...], total } }`, one level deeper than
   * every other list endpoint. Unwrapping once (`res.data.data`) leaves an
   * object, not the array the page needs — same root cause already found
   * and fixed on mobile (see Mobile/src/api/endpoints/notifications.api.ts).
   * Rows also nest title/body/read-state under `.notification`/`.status`
   * rather than flat `title`/`message`/`isRead` — flatten that here too so
   * the page can render rows directly.
   */
  listMine: async (params?: Record<string, unknown>): Promise<{ data: NotificationRow[] }> => {
    const res = await api.get<{ data: { data: NotificationRecordRow[]; total: number } }>(
      '/notifications/my',
      { params },
    );
    const rows = res.data?.data?.data ?? [];
    return {
      data: rows.map((row) => ({
        id: row.id,
        title: row.notification?.title ?? 'Notification',
        message: row.notification?.body ?? '',
        isRead: row.status === 'READ' || row.readAt != null,
        type: row.notification?.type ?? null,
        createdAt: row.createdAt,
      })),
    };
  },
  markRead: (id: string) => api.patch(`/notifications/my/${id}/read`, {}),
  send: (data: {
    title: string;
    body: string;
    type?: string;
    /** Who gets it; everyone when left out. */
    audience?: 'ALL_RESIDENTS' | 'COMMITTEE' | 'STAFF' | 'BUILDING' | 'SPECIFIC_FLATS';
    /** The buildings (BUILDING) or flats (SPECIFIC_FLATS) it goes to. */
    audienceConfig?: { buildingIds?: string[]; flatIds?: string[] };
  }) => api.post('/notifications', { type: 'GENERAL', ...data }),
};

// Users (society-scoped)
export const usersApi = {
  listSociety: (params?: Record<string, unknown>) => api.get('/users/society', { params }),
  addMember: (data: { userId: string; flatId?: string; role: string; isPrimary?: boolean }) =>
    api.post('/users/society/add-member', data),
  removeMember: (userId: string) => api.delete(`/users/society/${userId}/remove`),
};

// Salaries
export const salariesApi = {
  listEmployees: () => api.get('/salaries/employees'),
  createEmployee: (data: {
    name: string; designation: string; employeeCode?: string;
    phone?: string; email?: string; joinDate?: string; baseSalary: number;
  }) => api.post('/salaries/employees', data),
  listRecords: (params?: { month?: number; year?: number }) =>
    api.get('/salaries/records', { params }),
  processSalary: (data: {
    employeeId: string; salaryMonth: number; salaryYear: number;
    baseSalary?: number; additions?: number; deductions?: number;
    accountId?: string; notes?: string;
  }) => api.post('/salaries/process', data),
  paySalary: (recordId: string) => api.post(`/salaries/${recordId}/pay`),
  /** How far the books are closed: salaries for those months cannot be processed or paid. */
  lock: () => api.get('/salaries/lock'),
};

// Meetings
export const meetingsApi = {
  list: (params?: Record<string, unknown>) => api.get('/meetings', { params }),
  create: (data: { title: string; meetingDate: string; location?: string; agenda?: string }) =>
    api.post('/meetings', data),
  get: (id: string) => api.get(`/meetings/${id}`),
  addMinutes: (id: string, data: { content: string; summary?: string }) =>
    api.post(`/meetings/${id}/minutes`, data),
  // Missing entirely before — minutes stayed unpublished forever, so no
  // resident could ever see them regardless of the publishMeetingMinutes
  // setting, since Meeting.isPublished never got set from this UI.
  publish: (id: string) => api.post(`/meetings/${id}/publish`, {}),
};

// Documents
export const documentsApi = {
  list: (params?: { category?: string }) => api.get('/documents', { params }),
  // Registers a document by external link — no file storage involved. For an
  // actual file, use the multipart upload against /api/backend-file/documents
  // instead (see the Documents page); fileKey here is never a server path.
  create: (data: {
    title: string; description?: string; fileName: string;
    fileKey: string; fileSize: number; mimeType: string;
    accessLevel: string; category?: string;
    // Only meaningful for staff/admin registering a link on a resident's
    // behalf with accessLevel FLAT_PRIVATE; a resident's own flatId is
    // always used server-side regardless of what's sent here.
    flatId?: string;
  }) => api.post('/documents', data),
  get: (id: string) => api.get(`/documents/${id}`),
  remove: (id: string) => api.delete(`/documents/${id}`),
  // The "Payment Proofs" folder (admin / accountant): payment screenshots, each tagged with its month.
  paymentProofs: () => api.get('/documents/payment-proofs'),
};

// Helpdesk / Maintenance Requests
export const helpdeskApi = {
  list: (params?: { status?: string; category?: string; page?: number; limit?: number }) =>
    api.get('/helpdesk', { params }),
  get: (id: string) => api.get(`/helpdesk/${id}`),
  create: (data: {
    title: string; description?: string;
    category?: string; priority?: string; flatId?: string;
  }) => api.post('/helpdesk', data),
  updateStatus: (id: string, data: {
    status: string; adminNotes?: string; assignedToId?: string;
  }) => api.patch(`/helpdesk/${id}/status`, data),

  /** The reply thread, oldest first. The server refuses a resident who did
   *  not raise the request. */
  comments: (id: string): Promise<{ data: HelpdeskComment[] }> =>
    api.get(`/helpdesk/${id}/comments`),
  addComment: (id: string, body: string): Promise<{ data: HelpdeskComment }> =>
    api.post(`/helpdesk/${id}/comments`, { body }),
};

export interface HelpdeskComment {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  /** Computed server-side: whether the person who raised the request wrote
   *  this line. Decides which side of the thread it sits on. */
  isFromResident: boolean;
  author: { id: string; firstName: string; lastName: string };
}

// Audit Logs
export const auditLogsApi = {
  list: (params?: {
    page?: number; limit?: number; action?: string;
    entityType?: string; fromDate?: string; toDate?: string;
  }) => api.get('/audit-logs', { params }),
};

// Accounts & Funds
export const accountsApi = {
  listAccounts: (params?: Record<string, unknown>) => api.get('/accounts', { params }),
  /** An account is where money is tracked — a bank account or a cash box —
   *  not a connection to a bank. At least one must exist before any payment
   *  can be approved, since approval asks which account it landed in. */
  createAccount: (data: unknown) => api.post('/accounts', data),
  getAccount: (id: string) => api.get(`/accounts/${id}`),
  /** Deletes an account made by mistake; one that has already been used is only taken off the lists and out of the totals. */
  deleteAccount: (id: string) => api.delete(`/accounts/${id}`),
  /** Raises or lowers an account's balance by hand to match the bank. A comment is required; admin only. */
  adjustAccount: (id: string, data: { direction: 'INCREASE' | 'DECREASE'; amount: number; comment: string }) =>
    api.post(`/accounts/${id}/adjust`, data),
  /** Raises or lowers a fund by hand, with a comment. Lowering is admin only. `accountId` also moves that bank account. */
  adjustFund: (
    id: string,
    data: { direction: 'INCREASE' | 'DECREASE'; amount: number; comment: string; accountId?: string },
  ) => api.post(`/funds/${id}/adjust`, data),
  /** Every entry that has moved a fund, newest first, with the comments. */
  fundHistory: (id: string) => api.get(`/funds/${id}/history`),
  listFunds: (params?: Record<string, unknown>) => api.get('/funds', { params }),
  createFund: (data: unknown) => api.post('/funds', data),
  /** Where the money is: the bank, the corpus, every other fund and what is left, with a check that they add up. */
  fundSummary: () => api.get('/funds/summary'),
  /** Adds money to a fund. Passing `accountId` also credits that bank
   *  account — correct for money arriving now, but double-counts anything
   *  already recorded through the payments flow. */
  contributeToFund: (
    id: string,
    data: { amount: number; description?: string; contributionDate?: string; accountId?: string },
  ) => api.post(`/funds/${id}/contribute`, data),
  getTransactions: (accountId: string, params?: Record<string, unknown>) =>
    api.get(`/accounts/${accountId}/transactions`, { params }),
};

// Platform admin — society directory. Every route here requires
// isPlatformAdmin (PlatformAdminGuard), not a society membership.
export interface PlatformSocietyAdmin {
  id: string; firstName: string; lastName: string; email: string; phone: string | null;
}
export interface PlatformSociety {
  id: string;
  name: string;
  displayName: string | null;
  city: string | null;
  state: string | null;
  isActive: boolean;
  /** May this society send WhatsApp messages through the platform's number? Only the platform owner changes it. */
  whatsappAllowed: boolean;
  joinCode: string | null;
  /** Set when the society was removed with "keep the data". */
  deletedAt?: string | null;
  createdAt: string;
  _count: { memberships: number; buildings: number };
  admins: PlatformSocietyAdmin[];
}
export interface PurgeSocietyResult {
  id: string;
  name: string;
  deleted: Record<string, number>;
  usersRemoved: number;
  filesQueued: number;
}
export const platformApi = {
  /** `deleted: true` lists the societies that were removed (soft-deleted) instead of the live ones. */
  listSocieties: (params?: { page?: number; limit?: number; deleted?: boolean }): Promise<{ data: PaginatedResponse<PlatformSociety> }> =>
    api.get('/societies', { params }),
  getSociety: (id: string): Promise<{ data: PlatformSociety }> => api.get(`/societies/${id}`),

  /** A society's app name, logo and colour. A field left out is kept; null clears it. */
  getBranding: (id: string): Promise<{ data: Branding }> => api.get(`/societies/${id}/branding`),
  setBranding: (id: string, body: Partial<Branding>): Promise<{ data: Branding }> =>
    api.put(`/societies/${id}/branding`, body),

  stats: (): Promise<{
    data: {
      societies: number;
      activeSocieties: number;
      suspendedSocieties: number;
      newThisMonth: number;
      buildings: number;
      flats: number;
      members: number;
      admins: number;
    };
  }> => api.get('/societies/platform/stats'),

  /** Suspend or reinstate. Nothing is deleted either way — memberships,
   *  bills and history are untouched, so reinstating restores it as it was. */
  setSocietyStatus: (id: string, isActive: boolean) =>
    api.patch(`/societies/${id}/status`, { isActive }),

  /** Allow or stop a society from sending WhatsApp messages through the platform's number. Stopping drops what it had queued. */
  setSocietyWhatsapp: (id: string, allowed: boolean) =>
    api.patch(`/societies/${id}/whatsapp`, { allowed }),

  /** Soft delete — nothing is dropped, the society just stops appearing on the platform. */
  deleteSociety: (id: string) => api.delete(`/societies/${id}`),

  /** Permanent delete: erases the society, its data and the accounts of people who belonged to nothing else.
   *  `confirmName` is checked again on the server. There is no undo. */
  purgeSociety: (id: string, confirmName: string): Promise<{ data: PurgeSocietyResult }> =>
    api.post(`/societies/${id}/purge`, { confirmName }),

  /** `withoutSociety` lists accounts that belong to no live society — for example residents who were removed. */
  listUsers: (params?: { page?: number; limit?: number; search?: string; withoutSociety?: boolean }): Promise<{ data: PaginatedResponse<PlatformUser> }> =>
    api.get('/societies/platform/users', { params }),

  /** What deleting this account would remove, and anything that stops it. */
  userDeletionPreview: (id: string): Promise<{ data: PlatformUserDeletionPreview }> =>
    api.get(`/platform/users/${id}/deletion-preview`),

  /** Permanent delete of one account. `confirmEmail` is checked again on the server. There is no undo. */
  deleteUser: (id: string, confirmEmail: string): Promise<{ data: { id: string; name: string; email: string } }> =>
    api.post(`/platform/users/${id}/delete`, { confirmEmail }),

  overview: (id: string): Promise<{ data: PlatformSocietyOverview }> =>
    api.get(`/societies/${id}/overview`),

  storage: (): Promise<{ data: PlatformStorage }> => api.get('/platform/storage'),
  /** Opens a real SFTP connection — call only from an explicit button press. */
  checkStorage: (): Promise<{ data: PlatformStorageCheck }> => api.post('/platform/storage/check'),

  settings: (): Promise<{ data: PlatformSettings }> => api.get('/platform/settings'),
  updateSettings: (body: PlatformSettingsInput): Promise<{ data: PlatformSettings }> =>
    api.put('/platform/settings', body),

  admins: (): Promise<{ data: PlatformAdminUser[] }> => api.get('/platform/admins'),
  setAdminStatus: (id: string, isActive: boolean) => api.patch(`/platform/admins/${id}/status`, { isActive }),
  /** They set their own password by email — this never takes one. */
  inviteAdmin: (body: { email: string; firstName: string; lastName: string }): Promise<{ data: PlatformAdminUser & InviteMailResult }> =>
    api.post('/platform/admins', body),
  /** Logs in to the mail server and sends a real test message to the admin asking. */
  checkMail: (): Promise<{ data: MailCheckResult }> => api.post('/platform/mail/check'),
  // The WhatsApp gateway (OpenWA) connection: saved here instead of in the server's environment.
  whatsappGateway: (): Promise<{ data: WhatsappGatewayView }> => api.get('/platform/whatsapp/settings'),
  saveWhatsappGateway: (body: { url: string; apiKey?: string | null }): Promise<{ data: WhatsappGatewayView }> =>
    api.put('/platform/whatsapp/settings', body),
  clearWhatsappGateway: (): Promise<{ data: WhatsappGatewayView }> => api.delete('/platform/whatsapp/settings'),
  /** Every society that has linked a number and whether it is connected, plus any session that belongs to no society. */
  whatsappSessions: (): Promise<{ data: WhatsappSessionsOverview }> => api.get('/platform/whatsapp/sessions'),

  /** The mail login saved in the console (never the password) and where mail is sent from now. */
  mailSettings: (): Promise<{ data: MailSettingsView }> => api.get('/platform/mail/settings'),
  /** A blank password keeps the saved one. */
  saveMailSettings: (body: MailSettingsInput): Promise<{ data: MailSettingsView }> => api.put('/platform/mail/settings', body),
  /** Forget the saved login and go back to the server's SMTP_* environment variables. */
  clearMailSettings: (): Promise<{ data: MailSettingsView }> => api.delete('/platform/mail/settings'),
  /** For an admin who was invited but has not signed in yet. */
  resendInvite: (id: string): Promise<{ data: { id: string; email: string } & InviteMailResult }> =>
    api.post(`/platform/admins/${id}/resend-invite`),
};

export interface PlatformStorage {
  provider: string;
  basePath: string;
  totalFiles: number;
  totalBytes: number;
  byType: Record<'images' | 'pdf' | 'office' | 'other', { files: number; bytes: number }>;
  societies: { societyId: string; name: string; files: number; bytes: number }[];
}

export type PlatformStorageCheck =
  | { ok: true; base: string; home: string }
  | { ok: false; reason: string };

/** What actually happened to the invite email — the server waits for the mail server and reports it. */
export interface InviteMailResult {
  emailSent: boolean;
  emailError?: string;
}

export interface MailSettingsInput {
  host: string;
  port: number;
  username: string | null;
  password: string | null;
  fromAddress: string | null;
  fromName: string | null;
}

export interface MailSettingsView {
  /** Where mail is sent from right now. */
  source: 'console' | 'environment' | 'none';
  host: string | null;
  port: number | null;
  username: string | null;
  fromAddress: string | null;
  fromName: string | null;
  hasPassword: boolean;
  passwordUnreadable: boolean;
  environment: { host: string | null; port: number | null; user: string | null };
  updatedAt: string | null;
}

/** The outcome of the console's email check. The password is never part of it. */
export interface MailCheckResult {
  setup: { source: 'console' | 'environment' | 'none'; configured: boolean; host: string | null; port: number | null; user: string | null; from: string; appUrl: string; warnings: string[] };
  connection: { ok: true } | { ok: false; reason: string };
  test: { to: string; ok: true } | { to: string; ok: false; reason: string } | null;
}

export interface PlatformAdminUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface PlatformUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  isPlatformAdmin: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  memberships: {
    role: string;
    society: { id: string; name: string; displayName: string | null };
    flat: { flatCode: string } | null;
  }[];
}

export interface RemovedMember {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  flatCode: string | null;
  role: string;
  removedAt: string | null;
}

export interface PlatformUserDeletionPreview {
  user: { id: string; name: string; email: string; phone: string | null; isActive: boolean; isPlatformAdmin: boolean };
  memberships: { society: string; role: string; status: string }[];
  willRemove: { label: string; count: number }[];
  blockedBy: { label: string; count: number }[];
  reasons: string[];
  canDelete: boolean;
}

export interface PlatformSocietyOverview {
  society: PlatformSociety;
  flats: { total: number; byStatus: Record<string, number> };
  members: {
    total: number;
    byRole: Record<string, number>;
    activeLast30Days: number;
    lastLoginAt: string | null;
  };
  // Money values are Decimal strings.
  billing: {
    billsPublished: number;
    totalBilled: string;
    totalCollected: string;
    totalPending: string;
    overdueBills: number;
    paymentsAwaitingReview: number;
  };
  accounts: { count: number; totalBalance: string };
  recentActivity: {
    id: string;
    action: string;
    entityType: string | null;
    createdAt: string;
    actor: { firstName: string; lastName: string };
  }[];
}

// Optional "support the developer" prompt. Readable by every signed-in user;
// `support` is null unless the platform admin has switched it on with a UPI ID.
export interface SupportInfo {
  pricingMode: 'FREE' | 'PAID';
  support: { upiId: string; payeeName: string; message: string } | null;
}
export const supportApi = {
  info: (): Promise<{ data: SupportInfo }> => api.get('/support'),
};

export interface PlatformSettings {
  pricingMode: 'FREE' | 'PAID';
  supportEnabled: boolean;
  supportUpiId: string | null;
  supportPayeeName: string | null;
  supportMessage: string | null;
  updatedAt: string | null;
}
export type PlatformSettingsInput = Omit<PlatformSettings, 'updatedAt'>;

// Amenity booking — committee side. Spaces (hours, slots, approval, fee) and
// the booking requests residents make against them.
export const amenitiesApi = {
  list: (all = true): Promise<{ data: Amenity[] }> =>
    api.get('/amenities', { params: all ? { all: 'true' } : undefined }),
  create: (data: AmenityPayload) => api.post('/amenities', data),
  update: (id: string, data: AmenityPayload) => api.patch(`/amenities/${id}`, data),
};

export const amenityBookingsApi = {
  list: (params?: Record<string, unknown>): Promise<{ data: PaginatedResponse<AmenityBooking> }> =>
    api.get('/amenity-bookings', { params }),
  approve: (id: string) => api.post(`/amenity-bookings/${id}/approve`),
  reject: (id: string, reason?: string) => api.post(`/amenity-bookings/${id}/reject`, { reason }),
  cancel: (id: string) => api.post(`/amenity-bookings/${id}/cancel`),
  /** Records the fee as received into the account: credits its balance and writes the ledger entry. */
  collectFee: (id: string, accountId: string) => api.post(`/amenity-bookings/${id}/fee/collect`, { accountId }),
  waiveFee: (id: string) => api.post(`/amenity-bookings/${id}/fee/waive`),
};

// Visitor and gate — committee side. Guards and residents use the mobile app.
export const visitorsApi = {
  log: (params?: {
    page?: number; limit?: number; from?: string; to?: string;
    status?: VisitorEntryStatus; visitorType?: VisitorType; search?: string;
  }): Promise<{ data: PaginatedResponse<VisitorLogEntry> }> => api.get('/visitors', { params }),
  /** Decide a request nobody answered. A reason is required and goes in the audit trail. */
  override: (id: string, action: 'APPROVE' | 'REJECT', reason: string) =>
    api.post(`/visitors/${id}/override`, { action, reason }),
  policy: (): Promise<{ data: VisitorPolicy }> => api.get('/visitors/policy'),
  updatePolicy: (patch: Partial<VisitorPolicy>): Promise<{ data: VisitorPolicy }> => api.put('/visitors/policy', patch),
};

// Parcels at the gate — committee side. Guards record and hand over; residents see theirs, both in the mobile app.
export const parcelsApi = {
  log: (params?: {
    page?: number; limit?: number; from?: string; to?: string;
    status?: ParcelStatus; search?: string;
  }): Promise<{ data: PaginatedResponse<ParcelLogEntry> }> => api.get('/parcels', { params }),
};

// Household help — committee side. Residents add their own help and guards let them in, both in the mobile app.
export const helpersApi = {
  register: (params?: { page?: number; limit?: number; status?: HelperStatus; search?: string }): Promise<{ data: PaginatedResponse<HelperRow> }> =>
    api.get('/domestic-helpers', { params }),
  verify: (id: string) => api.post(`/domestic-helpers/${id}/verify`),
  /** A reason is required; it is shown to the households that employ them and kept in the audit trail. */
  suspend: (id: string, reason: string) => api.post(`/domestic-helpers/${id}/suspend`, { reason }),
  reinstate: (id: string) => api.post(`/domestic-helpers/${id}/reinstate`),
  visits: (params?: { page?: number; limit?: number; from?: string; to?: string; helperId?: string; search?: string }): Promise<{ data: PaginatedResponse<HelperVisitRow> }> =>
    api.get('/domestic-helper-visits', { params }),
};

// Vehicles and parking — committee side. Residents register their vehicles and guards look them up, both in the mobile app.
export const vehiclesApi = {
  register: (params?: { page?: number; limit?: number; search?: string; flatId?: string; removed?: boolean }): Promise<{ data: PaginatedResponse<VehicleRow> }> =>
    api.get('/vehicles', { params }),
  /** A reason is required; it is shown to the household and kept in the audit trail. */
  deactivate: (id: string, reason: string) => api.post(`/vehicles/${id}/deactivate`, { reason }),
  slots: (params?: { page?: number; limit?: number; search?: string; status?: SlotStatus }): Promise<{ data: PaginatedResponse<SlotRow> & { meta: { free: number; allocated: number } } }> =>
    api.get('/parking-slots', { params }),
  createSlot: (body: { code: string; area?: string; slotFor?: SlotFor; visitor?: boolean }) => api.post('/parking-slots', body),
  bulkSlots: (body: { prefix?: string; from: number; to: number; pad?: number; area?: string; slotFor?: SlotFor; visitor?: boolean }) => api.post('/parking-slots/bulk', body),
  deleteSlot: (id: string) => api.delete(`/parking-slots/${id}`),
  allocate: (id: string, flatId: string) => api.post(`/parking-slots/${id}/allocate`, { flatId }),
  release: (id: string) => api.post(`/parking-slots/${id}/release`),
};

// Staff attendance — committee side. Guards check staff in and out in the mobile app.
export const staffAttendanceApi = {
  staff: (): Promise<{ data: { id: string; name: string; designation: string }[] }> => api.get('/staff-attendance/staff'),
  shifts: (): Promise<{ data: Shift[] }> => api.get('/staff-shifts'),
  createShift: (body: { name: string; startTime: string; endTime: string }) => api.post('/staff-shifts', body),
  updateShift: (id: string, body: { name?: string; startTime?: string; endTime?: string; active?: boolean }) => api.patch(`/staff-shifts/${id}`, body),
  roster: (from: string, to: string): Promise<{ data: RosterRow[] }> => api.get('/staff-roster', { params: { from, to } }),
  assign: (body: { employeeIds: string[]; from: string; to: string; shiftId?: string | null; post?: string; weekdays?: number[] }): Promise<{ data: { assigned: number; days: number } }> => api.post('/staff-roster/assign', body),
  clear: (body: { employeeIds: string[]; from: string; to: string }): Promise<{ data: { cleared: number } }> => api.post('/staff-roster/clear', body),
  day: (date: string): Promise<{ data: { date: string; rows: DayRow[] } }> => api.get('/staff-attendance/day', { params: { date } }),
  mark: (body: { employeeId: string; date: string; status: AttendanceStatus; checkIn?: string; checkOut?: string; note?: string }) => api.post('/staff-attendance/mark', body),
  markDay: (date: string, entries: { employeeId: string; status: AttendanceStatus }[]) => api.post('/staff-attendance/mark-day', { date, entries }),
  summary: (month: string): Promise<{ data: { month: string; through: string | null; rows: SummaryRow[] } }> => api.get('/staff-attendance/summary', { params: { month } }),
  employeeMonth: (id: string, month: string): Promise<{ data: { employee: { id: string; name: string; designation: string }; month: string; summary: Omit<SummaryRow, 'employeeId' | 'name' | 'designation'>; days: MonthDay[] } }> =>
    api.get(`/staff-attendance/employee/${id}`, { params: { month } }),
};

// Monthly report of a closed month: collection, expenses item by item, balances on the closing day.
export const statementsApi = {
  monthlyReport: (periodId: string) => api.get(`/statements/period/${periodId}/report`),
};
