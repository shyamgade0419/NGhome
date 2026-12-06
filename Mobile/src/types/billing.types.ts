export type BillingPeriodStatus =
  | 'DRAFT'
  | 'CALCULATED'
  | 'REVIEW'
  | 'PUBLISHED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'CLOSED';

export type PaymentStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

// Matches backend BillingPeriod Prisma model
export interface BillingPeriod {
  id: string;
  societyId: string;
  periodYear: number;
  periodMonth: number;
  /** OPENING is the dues carried over from before NG Home — a bill in it is labelled "Opening balance". */
  kind?: 'REGULAR' | 'OPENING';
  startDate: string;
  endDate: string;
  dueDate: string;
  status: BillingPeriodStatus;
  totalBilled: string;
  totalCollected: string;
  totalPending: string;
  publishedAt: string | null;
  closedAt: string | null;
  createdAt: string;
}

// Derived helper — not from API
export function billingPeriodName(p: Pick<BillingPeriod, 'periodYear' | 'periodMonth' | 'kind'>): string {
  if (p.kind === 'OPENING') return 'Opening balance';
  const monthName = new Date(p.periodYear, p.periodMonth - 1).toLocaleString('default', {
    month: 'long',
  });
  return `${monthName} ${p.periodYear}`;
}

// Matches backend MaintenanceBill Prisma model
export interface MaintenanceBill {
  /** The flat's meter for the month (resident/admin bill detail); null when none was recorded. */
  waterReading?: { openingReading: number; closingReading: number; consumption: number; unit?: string } | null;
  id: string;
  societyId: string;
  billingPeriodId: string;
  flatId: string;
  flatCode: string;
  invoiceNumber: string;
  totalAmount: string;
  paidAmount: string;
  pendingAmount: string;
  /** Maintenance charge before water and adjustments. */
  baseAmount?: string;
  /** Water charge allocated to this flat for the period. */
  waterCharges?: string;
  /** Manual credits (negative) or surcharges (positive) — set via adjustBill(). */
  adjustments?: string;
  /** Exists on the real model but nothing anywhere ever sets it — see the
   *  round-6 audit. Always reads '0' today; kept typed for when that changes. */
  lateFee?: string;
  otherCharges?: string;
  /** Set by both the Maintenance Sheet's note editor and adjustBill() — the
   *  latter overwrites this field entirely rather than appending. */
  notes?: string | null;
  isPaid: boolean;
  isPublished: boolean;
  dueDate: string;
  /** The month this bill belongs to — present on the resident's own bill list. */
  billingPeriod?: { id: string; periodYear: number; periodMonth: number; kind?: 'REGULAR' | 'OPENING' };
  calculationSnapshot: Record<string, unknown>;
  lineItems?: BillLineItem[];
  createdAt: string;
}

export interface BillLineItem {
  id: string;
  componentName: string;
  componentType: string;
  description?: string;
  quantity?: string;
  rate?: string;
  amount: string;
  calculationNote?: string;
}

// Matches backend PaymentSubmission Prisma model (with joined relations from service layer)
export interface PaymentSubmission {
  id: string;
  societyId: string;
  flatId: string;
  userId: string;
  maintenanceBillId: string | null;
  billingPeriodId: string | null;
  amount: string;
  paymentDate: string;
  paymentMethod: 'BANK_TRANSFER' | 'UPI' | 'CASH' | 'CHEQUE' | 'NEFT' | 'RTGS' | 'IMPS' | 'OTHER';
  referenceNumber: string | null;
  utrNumber: string | null;
  bankName: string | null;
  chequeNumber: string | null;
  notes: string | null;
  status: PaymentStatus;
  reviewNotes: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  createdAt: string;
  // Joined relations (present when fetched by admin list/detail endpoints)
  flat?: { id: string; flatCode: string };
  user?: { id: string; firstName: string; lastName: string };
  maintenanceBill?: { id: string; invoiceNumber: string } | null;
  // Receipt/screenshot attached at submission — GET /payments/:id/proof
  // streams the actual bytes; this is just presence + display metadata.
  documents?: { id: string; fileName: string; mimeType: string }[];
}

// Matches backend Account Prisma model
export interface Account {
  id: string;
  societyId: string;
  name: string;
  accountType: 'SAVINGS' | 'CURRENT' | 'FIXED_DEPOSIT' | 'CASH' | 'OTHER';
  bankName: string | null;
  accountNumberMasked: string | null;
  currentBalance: string;
  isActive: boolean;
  description: string | null;
}

// Matches backend Fund Prisma model
export interface Fund {
  id: string;
  societyId: string;
  name: string;
  description: string | null;
  currentBalance: string;
  isVisibleToResidents: boolean;
  isActive: boolean;
}
