import { lateFeeVars } from './late-fee-note';
import { saveMonthlyReport } from '../statements/monthly-report';
import { waterCostSummaryOf, meterView } from '../water/water-cost-summary';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import {
  Injectable,
  Logger,
  Optional,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { NO_USAGE, PeriodUsage, deleteBlocker } from './billing-period-delete';
import { applyCreditToPeriod } from './advance-credit';
import { assertFutureDueDate } from './due-date';
import { refreshPeriodTotals } from './period-totals';
import { DiscountRule, discountFor } from './flat-discounts';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BillingCalculatorService } from './billing-calculator.service';
import { BillingRulesService } from '../billing-rules/billing-rules.service';
import { CreateBillingPeriodDto } from './dto/create-billing-period.dto';
import { Prisma, BillingPeriodStatus, BillingPeriodKind } from '@prisma/client';
import { generateInvoiceNumber } from '../common/utils/invoice-number';
import { getPaginationParams, buildPaginationMeta } from '../common/utils/pagination';
import { pickBillContact, describeContact } from './billing-contact';
import {
  DEFAULT_FINAL_REMINDER_TEMPLATE, DEFAULT_REMINDER_TEMPLATE, MONTH_NAMES, REMINDER_PLACEHOLDERS, readFinalReminderTemplate, readReminderTemplate, renderReminder,
} from './reminder-template';
import { FLAT_MEMBER_ROLE } from '../common/flat-member';
import { contactName, savedContacts } from '../flats/flat-contacts';

/** A flat's saved contact in the shape the bill-contact helpers read. It has no account, so no userId. */
function asCandidate(c: { firstName: string; lastName: string; phone: string; residencyType: 'OWNER' | 'TENANT'; createdAt: Date } | undefined) {
  if (!c) return null;
  return { userId: null, residencyType: c.residencyType, isPrimary: false, joinedAt: c.createdAt, user: { firstName: c.firstName, lastName: c.lastName, phone: c.phone } };
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: BillingCalculatorService,
    private readonly billingRulesService: BillingRulesService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly whatsapp?: WhatsappService,
  ) {}

  async createPeriod(societyId: string, dto: CreateBillingPeriodDto) {
    assertFutureDueDate(dto.dueDate);

    const existing = await this.prisma.billingPeriod.findFirst({
      where: { societyId, periodYear: dto.periodYear, periodMonth: dto.periodMonth },
    });
    if (existing) throw new BadRequestException('Billing period already exists for this month');

    return this.prisma.billingPeriod.create({
      data: {
        societyId,
        periodYear: dto.periodYear,
        periodMonth: dto.periodMonth,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        dueDate: new Date(dto.dueDate),
        status: BillingPeriodStatus.DRAFT,
        notes: dto.notes,
      },
    });
  }

  async generateBills(societyId: string, periodId: string, generatedById: string) {
    const period = await this.findPeriod(societyId, periodId);

    if (!['DRAFT', 'CALCULATED'].includes(period.status)) {
      throw new BadRequestException('Bills can only be generated for DRAFT or CALCULATED periods');
    }

    const config = await this.prisma.societyConfiguration.findUnique({ where: { societyId } });
    if (!config) throw new BadRequestException('Society configuration not found');

    // Get active billing rules
    const rules = await this.billingRulesService.findActive(societyId, period.startDate);

    // Get all active flats
    const flats = await this.prisma.flat.findMany({
      where: { societyId, isActive: true, deletedAt: null, status: 'ACTIVE' },
      include: {
        memberships: { where: { status: 'ACTIVE' } },
      },
    });

    // Standing discounts in force for this period, by flat: they are taken off every bill generated, so a
    // regenerate keeps them (unlike a one-off adjustment on a single bill, which a regenerate wipes).
    const discountRows = await this.prisma.flatDiscount.findMany({
      where: {
        societyId,
        isActive: true,
        effectiveFrom: { lte: period.startDate },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: period.startDate } }],
      },
      orderBy: { createdAt: 'asc' },
    });
    const discountsByFlat = new Map<string, DiscountRule[]>();
    for (const row of discountRows) {
      discountsByFlat.set(row.flatId, [...(discountsByFlat.get(row.flatId) ?? []), row]);
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Delete existing draft bills for this period
      await tx.billLineItem.deleteMany({
        where: { maintenanceBill: { billingPeriodId: periodId, societyId } },
      });
      await tx.maintenanceBill.deleteMany({
        where: { billingPeriodId: periodId, societyId },
      });

      // Build flat → total water charge map from any readings recorded for this period
      const waterReadings = await tx.waterMeterReading.findMany({
        where: { societyId, billingPeriodId: periodId },
        select: { flatId: true, calculatedAmount: true, excessUnits: true, excessCharge: true },
      });
      const waterChargesMap = new Map<string, number>();
      // What part of each flat's water charge came from units above the usage limit, for the bill's wording.
      const waterExcessMap = new Map<string, { units: number; charge: number }>();
      for (const r of waterReadings) {
        const prev = waterChargesMap.get(r.flatId) ?? 0;
        waterChargesMap.set(r.flatId, prev + (r.calculatedAmount?.toNumber() ?? 0));
        if (r.excessCharge && r.excessCharge.greaterThan(0)) {
          const ex = waterExcessMap.get(r.flatId) ?? { units: 0, charge: 0 };
          waterExcessMap.set(r.flatId, {
            units: ex.units + (r.excessUnits?.toNumber() ?? 0),
            charge: ex.charge + r.excessCharge.toNumber(),
          });
        }
      }

      let invoiceNumber = config.invoiceCurrentNumber;
      const bills = [];

      for (const flat of flats) {
        const flatCtx = {
          flatId: flat.id,
          flatCode: flat.flatCode,
          area: flat.area,
          category: flat.category,
          parkingSlots: flat.parkingSlots,
          residentCount: flat.memberships.filter((m) => m.role !== 'SECURITY_GUARD').length,
          buildingId: flat.buildingId,
        };

        const billResult = this.calculator.calculateFlatBill(flatCtx, rules);
        const waterCharge = waterChargesMap.get(flat.id) ?? 0;
        const grandTotal = billResult.baseAmount + waterCharge;
        const discount = discountFor(discountsByFlat.get(flat.id) ?? [], new Prisma.Decimal(billResult.baseAmount), period.startDate);
        const payable = new Prisma.Decimal(grandTotal).minus(discount.total);
        const invNumber = generateInvoiceNumber(config.invoicePrefix, invoiceNumber++);

        const calculationSnapshot = {
          rules: rules.map((r) => ({
            id: r.id,
            name: r.name,
            type: r.calculationType,
            config: r.config,
            components: r.components.map((c) => ({
              id: c.id,
              name: c.name,
              type: c.componentType,
              calculationType: c.calculationType,
              amount: c.amount?.toNumber() ?? null,
              rate: c.rate?.toNumber() ?? null,
              config: c.config,
            })),
          })),
          lineItems: billResult.lineItems.map((li) => ({
            componentName: li.componentName,
            componentType: li.componentType,
            quantity: li.quantity,
            rate: li.rate,
            amount: li.amount,
            calculationNote: li.calculationNote,
          })),
          flatArea: flat.area?.toNumber(),
          residentCount: flatCtx.residentCount,
          waterCharge,
          discount: discount.total.toString(),
          discountReasons: discount.reasons,
          generatedAt: new Date().toISOString(),
          generatedBy: generatedById,
        };

        const waterExcess = waterExcessMap.get(flat.id);
        const waterLineItem = waterCharge > 0
          ? [{
              componentName: 'Water Charges',
              componentType: 'WATER',
              description: 'Water meter reading charge for billing period',
              amount: new Prisma.Decimal(waterCharge),
              calculationNote: waterExcess
                ? `Water usage: ₹${waterCharge.toFixed(2)}, including ₹${waterExcess.charge.toFixed(2)} for ${waterExcess.units} KL above the usage limit`
                : `Water usage: ₹${waterCharge.toFixed(2)}`,
            }]
          : [];

        const discountLineItem = discount.total.greaterThan(0)
          ? [{
              componentName: 'Discount',
              componentType: 'DISCOUNT',
              description: discount.reasons.join(', '),
              amount: discount.total.negated(),
              calculationNote: 'Standing discount for this flat',
            }]
          : [];

        const bill = await tx.maintenanceBill.create({
          data: {
            societyId,
            billingPeriodId: periodId,
            flatId: flat.id,
            invoiceNumber: invNumber,
            flatCode: flat.flatCode,
            flatArea: flat.area,
            flatCategory: flat.category,
            residentCount: flatCtx.residentCount,
            baseAmount: new Prisma.Decimal(billResult.baseAmount),
            waterCharges: new Prisma.Decimal(waterCharge),
            adjustments: discount.total.negated(),
            totalAmount: payable,
            pendingAmount: payable,
            dueDate: period.dueDate,
            calculationSnapshot: calculationSnapshot as Prisma.InputJsonValue,
            lineItems: {
              create: [
                ...billResult.lineItems.map((li) => ({
                  billingRuleId: li.billingRuleId,
                  componentName: li.componentName,
                  componentType: li.componentType,
                  description: li.description,
                  quantity: li.quantity ? new Prisma.Decimal(li.quantity) : undefined,
                  rate: li.rate ? new Prisma.Decimal(li.rate) : undefined,
                  amount: new Prisma.Decimal(li.amount),
                  calculationNote: li.calculationNote,
                })),
                ...waterLineItem,
                ...discountLineItem,
              ],
            },
          },
        });

        bills.push(bill);
      }

      // Update invoice counter
      await tx.societyConfiguration.update({
        where: { societyId },
        data: { invoiceCurrentNumber: invoiceNumber },
      });

      const totalBilled = bills.reduce(
        (sum, b) => sum + b.totalAmount.toNumber(),
        0,
      );

      await tx.billingPeriod.update({
        where: { id: periodId },
        data: {
          status: BillingPeriodStatus.CALCULATED,
          totalBilled: new Prisma.Decimal(totalBilled),
          totalPending: new Prisma.Decimal(totalBilled),
          totalCollected: new Prisma.Decimal(0),
        },
      });

      return { billsGenerated: bills.length, totalBilled };
    });

    return result;
  }

  async publishPeriod(societyId: string, periodId: string, publishedById: string) {
    const period = await this.findPeriod(societyId, periodId);

    if (period.status !== BillingPeriodStatus.REVIEW && period.status !== BillingPeriodStatus.CALCULATED) {
      throw new BadRequestException('Period must be in CALCULATED or REVIEW status to publish');
    }
    // A draft can sit for weeks: its date may have been ahead when it was made and be gone now.
    assertFutureDueDate(period.dueDate);

    const published = await this.prisma.$transaction(async (tx) => {
      // Lock the flats that hold advance credit before touching any bill — the order a payment's
      // settlement uses too (flat, then its bills) — so the two cannot deadlock or spend a credit twice.
      await tx.$queryRaw`
        SELECT id FROM flats
        WHERE "societyId" = ${societyId} AND "creditBalance" > 0
        ORDER BY id FOR NO KEY UPDATE`; // not FOR UPDATE: see settleOldestFirst

      await tx.maintenanceBill.updateMany({
        where: { billingPeriodId: periodId, societyId },
        data: { isPublished: true },
      });

      // A flat that has paid ahead has its next bill paid from that credit as it is published.
      await applyCreditToPeriod(tx, societyId, periodId);

      return tx.billingPeriod.update({
        where: { id: periodId },
        data: {
          status: BillingPeriodStatus.PUBLISHED,
          publishedAt: new Date(),
          publishedById,
        },
      });
    });

    // Publishing is the moment bills become visible, and until now nothing
    // told anyone. Residents had to open the app on the off-chance. Sent
    // outside the transaction and best-effort — a failed notification must
    // not roll back a period that is already published.
    const periodLabel = new Date(published.periodYear, published.periodMonth - 1, 1)
      .toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const dueLabel = published.dueDate.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
    });

    await this.notifications.notifyQuietly(
      () =>
        this.notifications.send(societyId, {
          title: `${periodLabel} bill is ready`,
          body: `Your maintenance bill for ${periodLabel} is now available. Due ${dueLabel}.`,
          type: 'BILL_PUBLISHED',
          data: { billingPeriodId: periodId },
        }),
      `billing period ${periodId} published`,
    );

    // The same news on WhatsApp, to the tenant (else the owner) of each flat that owes. Only queued here — it is
    // sent later, spaced out — so it cannot slow or fail the publish.
    await this.notifications.notifyQuietly(
      async () => {
        await this.whatsapp?.enqueuePublished(societyId, periodId);
      },
      `billing period ${periodId} published (WhatsApp)`,
    );

    return published;
  }

  /**
   * Correct a period's due date. The late fines charged against the old date come off, and those bills can be fined
   * again only if they are still unpaid after the new date. A fine already paid stays, since taking it off would
   * leave the flat having paid more than its bill.
   */
  async changeDueDate(societyId: string, periodId: string, dueDate: string, actorId: string) {
    const period = await this.findPeriod(societyId, periodId);
    if (period.kind === BillingPeriodKind.OPENING) throw new BadRequestException('Opening balances have no due date to change.');
    if (period.status === BillingPeriodStatus.CLOSED) {
      throw new BadRequestException('The period is closed, so its bills cannot be changed.');
    }
    assertFutureDueDate(dueDate);
    const day = dueDate.slice(0, 10);
    const newDate = new Date(day);

    const result = await this.prisma.$transaction(async (tx) => {
      // Hold the bills while they are rewritten, so a payment or a fine landing now is counted after.
      await tx.$queryRaw`SELECT id FROM maintenance_bills WHERE "billingPeriodId" = ${periodId} AND "societyId" = ${societyId} FOR UPDATE`;
      const bills = await tx.maintenanceBill.findMany({ where: { billingPeriodId: periodId, societyId } });

      let finesRemoved = 0;
      let finesKept = 0;
      for (const bill of bills) {
        const fined = bill.lateFee.greaterThan(0);
        const total = bill.totalAmount.minus(bill.lateFee);
        if (fined && bill.paidAmount.greaterThan(total)) {
          finesKept += 1;
          await tx.maintenanceBill.update({ where: { id: bill.id }, data: { dueDate: newDate } });
          continue;
        }
        const pending = total.minus(bill.paidAmount);
        await tx.maintenanceBill.update({
          where: { id: bill.id },
          data: {
            dueDate: newDate,
            lateFeeAppliedAt: null,
            ...(fined ? { lateFee: 0, totalAmount: total, pendingAmount: pending, isPaid: pending.lessThanOrEqualTo(0) } : {}),
          },
        });
        if (fined) {
          await tx.billLineItem.deleteMany({ where: { maintenanceBillId: bill.id, componentType: 'LATE_FEE' } });
          finesRemoved += 1;
        }
      }

      await tx.billingPeriod.update({ where: { id: periodId }, data: { dueDate: newDate } });
      await refreshPeriodTotals(tx, societyId, periodId);
      await tx.auditLog.create({
        data: {
          societyId,
          actorId,
          action: 'BILL_MODIFIED',
          entityType: 'BillingPeriod',
          entityId: periodId,
          oldValues: { dueDate: period.dueDate.toISOString().slice(0, 10) },
          newValues: { dueDate: day, finesRemoved, finesKept },
        },
      });
      return { finesRemoved, finesKept, bills: bills.map((b) => ({ id: b.id, flatId: b.flatId, isPublished: b.isPublished })) };
    });

    // Residents are only told when they have already seen the bills.
    if (result.bills.some((b) => b.isPublished)) {
      const label = newDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      const month = `${MONTH_NAMES[period.periodMonth] ?? ''} ${period.periodYear}`.trim();
      await this.notifications.notifyQuietly(
        () =>
          this.notifications.send(societyId, {
            title: `${month} due date corrected`,
            body: `Your maintenance bill for ${month} is now due on ${label}.`,
            type: 'BILL_PUBLISHED',
            data: { billingPeriodId: periodId },
          }),
        `due date of period ${periodId} changed`,
      );
      await this.notifications.notifyQuietly(
        async () => {
          await this.whatsapp?.requeueForNewDueDate(societyId, periodId, result.bills);
        },
        `due date of period ${periodId} changed (WhatsApp)`,
      );
    }

    return { dueDate: day, finesRemoved: result.finesRemoved, finesKept: result.finesKept };
  }

  async closePeriod(societyId: string, periodId: string, closedById: string) {
    const period = await this.findPeriod(societyId, periodId);

    const allowed: BillingPeriodStatus[] = [
      BillingPeriodStatus.PUBLISHED,
      BillingPeriodStatus.PARTIALLY_PAID,
      BillingPeriodStatus.PAID,
    ];

    if (!allowed.includes(period.status)) {
      throw new BadRequestException('Period must be PUBLISHED, PARTIALLY_PAID, or PAID to close');
    }

    const closed = await this.prisma.billingPeriod.update({
      where: { id: periodId },
      data: {
        status: BillingPeriodStatus.CLOSED,
        closedAt: new Date(),
        closedById,
      },
    });
    // Write down the month's report (collection, expenses, balances of this day) so residents can read it. A failure here
    // must not undo the close: the report is made from the same figures the first time anyone asks for it.
    try {
      await saveMonthlyReport(this.prisma, societyId, closed, closedById);
    } catch (e) {
      this.logger.error(`Monthly report for period ${periodId} was not saved: ${e instanceof Error ? e.message : e}`);
    }
    return closed;
  }

  /** Returns published periods only — used by the resident-accessible statement page. */
  async listPublishedPeriods(societyId: string) {
    return this.prisma.billingPeriod.findMany({
      where: {
        societyId,
        // Not the opening period: it is dues carried over, not a month with a statement of its own.
        kind: BillingPeriodKind.REGULAR,
        status: { in: ['PUBLISHED', 'PARTIALLY_PAID', 'PAID', 'CLOSED'] },
      },
      select: {
        id: true,
        periodYear: true,
        periodMonth: true,
        status: true,
        dueDate: true,
        totalBilled: true,
        totalCollected: true,
        totalPending: true,
      },
      orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
      take: 24,
    });
  }

  async findPeriods(societyId: string, page: number, limit: number) {
    const { skip, take } = getPaginationParams({ page, limit });
    const [periods, total] = await Promise.all([
      this.prisma.billingPeriod.findMany({
        skip,
        take,
        where: { societyId, kind: BillingPeriodKind.REGULAR },
        orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
      }),
      this.prisma.billingPeriod.count({ where: { societyId, kind: BillingPeriodKind.REGULAR } }),
    ]);

    // Each period says whether it can be deleted, so the screen shows the option only where it works.
    const usage = await this.periodUsage(societyId, periods.map((p) => p.id));
    const data = periods.map((p) => ({ ...p, canDelete: deleteBlocker(p.status, usage.get(p.id) ?? NO_USAGE) === null }));
    return { data, meta: buildPaginationMeta(total, page, limit) };
  }

  /** What each period holds. Payments and water readings carry only the period's id, with no database link to it. */
  private async periodUsage(societyId: string, periodIds: string[]): Promise<Map<string, PeriodUsage>> {
    const usage = new Map<string, PeriodUsage>(periodIds.map((id) => [id, { ...NO_USAGE }]));
    if (periodIds.length === 0) return usage;
    const where = { societyId, billingPeriodId: { in: periodIds } };
    const [bills, payments, readings, statements] = await Promise.all([
      this.prisma.maintenanceBill.groupBy({ by: ['billingPeriodId'], where, _count: { _all: true } }),
      this.prisma.paymentSubmission.groupBy({ by: ['billingPeriodId'], where, _count: { _all: true } }),
      this.prisma.waterMeterReading.groupBy({ by: ['billingPeriodId'], where, _count: { _all: true } }),
      this.prisma.monthlyStatement.groupBy({ by: ['billingPeriodId'], where, _count: { _all: true } }),
    ]);
    const add = (rows: { billingPeriodId: string | null; _count: { _all: number } }[], key: keyof PeriodUsage) => {
      for (const r of rows) if (r.billingPeriodId) usage.get(r.billingPeriodId)![key] = r._count._all;
    };
    add(bills, 'bills');
    add(payments, 'payments');
    add(readings, 'waterReadings');
    add(statements, 'statements');
    return usage;
  }

  /**
   * Delete a period, only if it holds nothing. The bills and the statement are also held by the
   * database (a delete with either present is refused), so a bill generated at the same instant
   * cannot be lost; payments and water readings are checked here.
   */
  async deletePeriod(societyId: string, periodId: string, actorId: string) {
    const period = await this.findPeriod(societyId, periodId);
    const usage = (await this.periodUsage(societyId, [periodId])).get(periodId) ?? NO_USAGE;
    const blocker = deleteBlocker(period.status, usage);
    if (blocker) throw new ConflictException(blocker);

    try {
      await this.prisma.$transaction([
        this.prisma.billingPeriod.delete({ where: { id: periodId } }),
        this.prisma.auditLog.create({
          data: {
            societyId,
            actorId,
            action: 'OTHER',
            entityType: 'BillingPeriod',
            entityId: periodId,
            oldValues: { periodYear: period.periodYear, periodMonth: period.periodMonth, status: period.status } as Prisma.InputJsonValue,
          },
        }),
      ]);
    } catch (err) {
      // A bill or statement appeared between the check and the delete: the database refused.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw new ConflictException('This period just received data, so it cannot be deleted.');
      }
      throw err;
    }
    return { success: true };
  }

  /** A flat's advance credit: the balance, and the latest times it was added to or used. */
  async getFlatCredit(societyId: string, flatId: string) {
    const [flat, entries] = await Promise.all([
      this.prisma.flat.findFirst({ where: { id: flatId, societyId }, select: { creditBalance: true } }),
      this.prisma.flatCreditEntry.findMany({
        where: { societyId, flatId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, amount: true, kind: true, createdAt: true },
      }),
    ]);
    return { balance: (flat?.creditBalance ?? new Prisma.Decimal(0)).toString(), entries };
  }

  async findPeriod(societyId: string, periodId: string) {
    const period = await this.prisma.billingPeriod.findFirst({
      where: { id: periodId, societyId },
    });
    if (!period) throw new NotFoundException('Billing period not found');
    return period;
  }

  async findBillsByPeriod(societyId: string, periodId: string, page: number, limit: number) {
    await this.findPeriod(societyId, periodId);
    const { skip, take } = getPaginationParams({ page, limit });
    const [data, total] = await Promise.all([
      this.prisma.maintenanceBill.findMany({
        skip,
        take,
        where: { societyId, billingPeriodId: periodId },
        include: {
          flat: {
            select: {
              id: true,
              flatCode: true,
              // Every active resident, so the person a reminder goes to can be chosen: the tenant when
              // there is one, otherwise the owner (see pickBillContact).
              memberships: {
                where: { status: 'ACTIVE', role: FLAT_MEMBER_ROLE },
                select: {
                  residencyType: true,
                  isPrimary: true,
                  joinedAt: true,
                  user: { select: { phone: true, firstName: true, lastName: true } },
                },
              },
            },
          },
        },
        orderBy: { flatCode: 'asc' },
      }),
      this.prisma.maintenanceBill.count({ where: { societyId, billingPeriodId: periodId } }),
    ]);
    const saved = await savedContacts(this.prisma, societyId, data.map((b) => b.flat.id));
    return {
      data: data.map(({ flat, ...bill }) => ({
        ...bill,
        flat: { id: flat.id, flatCode: flat.flatCode },
        ...describeContact(pickBillContact(flat.memberships) ?? asCandidate(saved.get(flat.id))),
      })),
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  /** The reminder wording in use, the default to go back to, and the placeholders a template may use. */
  async getReminderTemplate(societyId: string) {
    const config = await this.prisma.societyConfiguration.findUnique({ where: { societyId }, select: { additionalConfig: true } });
    const template = readReminderTemplate(config?.additionalConfig);
    const finalTemplate = readFinalReminderTemplate(config?.additionalConfig);
    return {
      template,
      isDefault: template === DEFAULT_REMINDER_TEMPLATE,
      defaultTemplate: DEFAULT_REMINDER_TEMPLATE,
      // The follow-up: sent to a flat that has already been reminded about its bill and still has not paid.
      finalTemplate,
      isFinalDefault: finalTemplate === DEFAULT_FINAL_REMINDER_TEMPLATE,
      defaultFinalTemplate: DEFAULT_FINAL_REMINDER_TEMPLATE,
      placeholders: REMINDER_PLACEHOLDERS,
    };
  }

  /**
   * Every unpaid, published bill of a period with the person it is addressed to (the tenant, else the owner) and
   * the reminder worded from the society's template. Built here, once, so the web and the phone say the same thing.
   */
  async getReminders(societyId: string, periodId: string) {
    const period = await this.findPeriod(societyId, periodId);
    const [society, config, bills] = await Promise.all([
      this.prisma.society.findUnique({ where: { id: societyId }, select: { name: true, displayName: true } }),
      this.prisma.societyConfiguration.findUnique({
        where: { societyId },
        select: { additionalConfig: true, lateFeeType: true, lateFeeValue: true, lateFeeMaxAmount: true, gracePeriodDays: true },
      }),
      this.prisma.maintenanceBill.findMany({
        where: { societyId, billingPeriodId: periodId, isPublished: true, isPaid: false, pendingAmount: { gt: 0 } },
        include: {
          flat: {
            select: {
              memberships: {
                where: { status: 'ACTIVE', role: FLAT_MEMBER_ROLE },
                select: {
                  userId: true,
                  residencyType: true,
                  isPrimary: true,
                  joinedAt: true,
                  user: { select: { phone: true, firstName: true, lastName: true } },
                },
              },
            },
          },
        },
        orderBy: { flatCode: 'asc' },
      }),
    ]);

    const template = readReminderTemplate(config?.additionalConfig);
    const upi = ((config?.additionalConfig as { upiId?: unknown } | null)?.upiId as string | undefined) ?? '';
    const societyName = society?.displayName || society?.name || 'Society';
    const month = `${MONTH_NAMES[period.periodMonth] ?? ''} ${period.periodYear}`.trim();
    const dueDate = period.dueDate
      ? period.dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
      : '';
    const money = (d: Prisma.Decimal) => Number(d).toLocaleString('en-IN', { maximumFractionDigits: 2 });

    const saved = await savedContacts(this.prisma, societyId, bills.map((b) => b.flatId));
    return bills.map((bill) => {
      const contact = pickBillContact(bill.flat.memberships);
      const info = describeContact(contact ?? asCandidate(saved.get(bill.flatId)));
      return {
        billId: bill.id,
        flatId: bill.flatId,
        flatCode: bill.flatCode,
        userId: contact?.userId ?? null,
        ...info,
        pendingAmount: bill.pendingAmount.toString(),
        message: renderReminder(template, {
          name: info.residentName ?? 'Resident',
          flat: bill.flatCode,
          month,
          amount: money(bill.pendingAmount),
          total: money(bill.totalAmount),
          dueDate,
          invoice: bill.invoiceNumber,
          society: societyName,
          upi,
          ...lateFeeVars(config, bill, new Date()),
        }),
      };
    });
  }

  /** Queue WhatsApp reminders for a period's unpaid flats, to go out of the society's own linked number in batches. */
  async sendWhatsappReminders(societyId: string, periodId: string, billIds?: string[]) {
    if (!this.whatsapp) throw new BadRequestException('WhatsApp is not available on this server.');
    await this.findPeriod(societyId, periodId);
    return this.whatsapp.enqueueBulkReminders(societyId, periodId, { billIds });
  }

  /**
   * Remind every unpaid flat at once, inside the app: an entry in the person's notification list and a phone alert.
   * Goes to the tenant when the flat has one, otherwise the owner — the same person the WhatsApp reminder is for.
   * A flat with nobody registered is counted, not guessed at.
   */
  async sendReminders(societyId: string, periodId: string) {
    const period = await this.findPeriod(societyId, periodId);
    const reminders = await this.getReminders(societyId, periodId);
    const month = `${MONTH_NAMES[period.periodMonth] ?? ''} ${period.periodYear}`.trim();

    let sent = 0;
    const withoutResident: string[] = [];
    for (const r of reminders) {
      if (!r.userId) {
        withoutResident.push(r.flatCode);
        continue;
      }
      await this.notifications.notifyQuietly(async () => {
        await this.notifications.sendToUsers(societyId, [r.userId as string], {
          title: `Maintenance reminder — Flat ${r.flatCode}`,
          body: `₹${Number(r.pendingAmount).toLocaleString('en-IN')} is still unpaid for ${month}. Please pay and upload your payment.`,
          type: 'BILL_REMINDER',
          data: { billId: r.billId },
        });
        sent += 1;
      }, `reminder for flat ${r.flatCode}`);
    }
    return { unpaid: reminders.length, sent, withoutResident };
  }

  async findMyBills(societyId: string, flatId: string, page: number, limit: number) {
    const { skip, take } = getPaginationParams({ page, limit });
    const [data, total] = await Promise.all([
      this.prisma.maintenanceBill.findMany({
        skip,
        take,
        where: { societyId, flatId, isPublished: true },
        include: {
          lineItems: true,
          billingPeriod: { select: { id: true, periodYear: true, periodMonth: true, kind: true } },
        },
        orderBy: [{ billingPeriod: { periodYear: 'desc' } }, { billingPeriod: { periodMonth: 'desc' } }],
      }),
      this.prisma.maintenanceBill.count({ where: { societyId, flatId, isPublished: true } }),
    ]);
    // Each bill's meter for its month, so the resident sees previous / current reading and units.
    const readings = await this.prisma.waterMeterReading.findMany({
      where: { societyId, flatId, billingPeriodId: { in: data.map((b) => b.billingPeriodId) } },
    });
    const withReadings = data.map((b) => ({
      ...b,
      waterReading: meterView(readings.find((r) => r.billingPeriodId === b.billingPeriodId)),
    }));
    return { data: withReadings, meta: buildPaginationMeta(total, page, limit) };
  }

  async findBillById(societyId: string, billId: string, flatId?: string) {
    const where: Prisma.MaintenanceBillWhereInput = { id: billId, societyId };
    if (flatId) {
      where.flatId = flatId;
      where.isPublished = true;
    }

    const bill = await this.prisma.maintenanceBill.findFirst({
      where,
      include: {
        lineItems: true,
        billingPeriod: true,
        flat: { select: { id: true, flatCode: true } },
        paymentSubmissions: {
          where: { status: { in: ['APPROVED', 'PENDING', 'UNDER_REVIEW'] } },
        },
      },
    });
    if (!bill) throw new NotFoundException('Bill not found');
    // The flat's meter for this month, so the bill can show previous / current reading and units.
    const reading = await this.prisma.waterMeterReading.findFirst({
      where: { societyId, flatId: bill.flatId, billingPeriodId: bill.billingPeriodId },
    });
    return { ...bill, waterReading: meterView(reading) };
  }

  /**
   * Resident: preview the flat's bill for the next period once bills have
   * been generated but before the period is officially published. DRAFT
   * periods have no bills yet (nothing to return); PUBLISHED and later are
   * already visible through the normal my-bills list — this fills only the
   * CALCULATED/REVIEW gap, and only for the caller's own flat.
   */
  async previewMyBill(societyId: string, flatId: string) {
    const period = await this.prisma.billingPeriod.findFirst({
      where: { societyId, status: { in: ['CALCULATED', 'REVIEW'] } },
      orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
    });
    if (!period) return null;

    const bill = await this.prisma.maintenanceBill.findFirst({
      where: { societyId, flatId, billingPeriodId: period.id },
      include: { lineItems: true },
    });
    if (!bill) return null;

    return { ...bill, periodStatus: period.status, isPreview: true as const };
  }

  /** Returns all bills for a period with line items — for holistic report / PDF download */
  async getPeriodReport(societyId: string, periodId: string) {
    const period = await this.findPeriod(societyId, periodId);
    const bills = await this.prisma.maintenanceBill.findMany({
      where: { societyId, billingPeriodId: periodId },
      include: {
        lineItems: { orderBy: { componentName: 'asc' } },
        flat: { select: { id: true, flatCode: true, area: true, bedrooms: true } },
      },
      orderBy: { flatCode: 'asc' },
    });

    const society = await this.prisma.society.findUnique({
      where: { id: societyId },
      select: { name: true, displayName: true, address: true, city: true, state: true },
    });

    return { society, period, bills };
  }

  /**
   * Comprehensive monthly maintenance statement per flat.
   * Returns general maintenance, water readings, adjustments/discount,
   * late fees, other charges, and arrears from prior unpaid bills —
   * giving admins and residents a single-view total payable breakdown.
   */
  async getPeriodStatement(societyId: string, periodId: string, viewerRole?: string) {
    const period = await this.findPeriod(societyId, periodId);

    const bills = await this.prisma.maintenanceBill.findMany({
      where: { societyId, billingPeriodId: periodId },
      include: {
        flat: {
          include: {
            memberships: {
              where: { status: 'ACTIVE', role: FLAT_MEMBER_ROLE },
              include: {
                user: { select: { firstName: true, lastName: true, phone: true } },
              },
            },
          },
        },
      },
      orderBy: { flatCode: 'asc' },
    });

    // Water readings keyed by flatId
    const waterReadings = await this.prisma.waterMeterReading.findMany({
      where: { societyId, billingPeriodId: periodId },
    });
    const waterByFlat = new Map<string, typeof waterReadings[0]>();
    for (const r of waterReadings) {
      waterByFlat.set(r.flatId, r);
    }

    const waterCostSummary = await waterCostSummaryOf(this.prisma, societyId, periodId);

    // Advance credit: what was paid ahead and used against each bill, and what each flat still holds.
    const advanceRows = await this.prisma.flatCreditEntry.groupBy({
      by: ['billId'],
      where: { societyId, kind: 'APPLIED_TO_BILL', billId: { in: bills.map((b) => b.id) } },
      _sum: { amount: true },
    });
    const advanceByBill = new Map(advanceRows.map((r) => [r.billId as string, (r._sum.amount?.toNumber() ?? 0) * -1]));

    // Arrears: sum of pendingAmount from other published-but-unpaid bills per flat
    const flatIds = bills.map((b) => b.flatId);
    const arrearsRows = await this.prisma.maintenanceBill.groupBy({
      by: ['flatId'],
      where: {
        societyId,
        flatId: { in: flatIds },
        isPublished: true,
        isPaid: false,
        // Earlier months only. Arrears are what was left unpaid BEFORE this month; counting every
        // other period also pulled later months' bills into an older statement.
        billingPeriod: {
          OR: [
            { periodYear: { lt: period.periodYear } },
            { periodYear: period.periodYear, periodMonth: { lt: period.periodMonth } },
          ],
        },
      },
      _sum: { pendingAmount: true },
    });
    const arrearsMap = new Map<string, number>();
    for (const r of arrearsRows) {
      arrearsMap.set(r.flatId, r._sum.pendingAmount?.toNumber() ?? 0);
    }

    const saved = await savedContacts(this.prisma, societyId, flatIds);
    const statements = bills.map((bill) => {
      const member = pickBillContact(bill.flat.memberships)?.user ?? null;
      const unregistered = member ? undefined : saved.get(bill.flatId);
      const resident = member ?? unregistered ?? null;
      const water = waterByFlat.get(bill.flatId) ?? null;
      const arrears = arrearsMap.get(bill.flatId) ?? 0;

      const generalMaintenance = bill.baseAmount.toNumber();
      const waterCharges = bill.waterCharges.toNumber();
      const adjustments = bill.adjustments.toNumber();
      const lateFee = bill.lateFee.toNumber();
      const otherCharges = bill.otherCharges.toNumber();
      const totalPayable = generalMaintenance + waterCharges + adjustments + lateFee + otherCharges + arrears;

      return {
        flatCode: bill.flatCode,
        flatId: bill.flatId,
        billId: bill.id,
        invoiceNumber: bill.invoiceNumber,
        isPaid: bill.isPaid,
        isPublished: bill.isPublished,
        notes: bill.notes ?? null,
        residentName: resident ? contactName(resident) : '—',
        // Every member can read this statement; neighbours get each other's names, not their numbers.
        residentPhone: viewerRole === 'RESIDENT' ? null : (resident?.phone ?? null),
        generalMaintenance,
        waterReading: water
          ? {
              openingReading: water.openingReading.toNumber(),
              closingReading: water.closingReading.toNumber(),
              consumption: water.consumption.toNumber(),
              unit: water.unit,
              effectiveRate: water.effectiveRate?.toNumber() ?? null,
              waterCharges: water.calculatedAmount?.toNumber() ?? null,
              excessUnits: water.excessUnits?.toNumber() ?? null,
              excessCharge: water.excessCharge?.toNumber() ?? null,
            }
          : null,
        waterCharges,
        adjustments,
        lateFee,
        otherCharges,
        arrears,
        totalPayable,
        advanceApplied: advanceByBill.get(bill.id) ?? 0,
        advanceBalance: bill.flat.creditBalance.toNumber(),
      };
    });

    return {
      period: {
        id: period.id,
        periodYear: period.periodYear,
        periodMonth: period.periodMonth,
        startDate: period.startDate,
        endDate: period.endDate,
        dueDate: period.dueDate,
        status: period.status,
        totalBilled: period.totalBilled.toNumber(),
        totalCollected: period.totalCollected.toNumber(),
        totalPending: period.totalPending.toNumber(),
      },
      // What the month's water cost was made of (municipal, tanker, pump electricity); null if not saved.
      waterCostSummary,
      statements,
    };
  }

  async updateBillNotes(societyId: string, billId: string, notes: string) {
    await this.findBillById(societyId, billId);
    return this.prisma.maintenanceBill.update({
      where: { id: billId },
      data: { notes: notes || null },
      select: { id: true, notes: true },
    });
  }

  async adjustBill(
    societyId: string,
    billId: string,
    adjustment: number,
    note: string,
  ) {
    const bill = await this.findBillById(societyId, billId);
    const period = await this.findPeriod(societyId, bill.billingPeriodId);

    if (['CLOSED', 'PUBLISHED', 'PAID'].includes(period.status)) {
      throw new ForbiddenException('Cannot adjust bills in CLOSED, PUBLISHED, or PAID periods');
    }

    // Increment rather than writing a total computed from the figure read
    // above: two adjustments applied to the same bill together would each
    // start from the same stale total and the second would erase the first.
    // pendingAmount is then derived from the post-increment values, so it
    // cannot disagree with the total it was calculated from.
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.maintenanceBill.update({
        where: { id: billId },
        data: {
          adjustments: { increment: adjustment },
          totalAmount: { increment: adjustment },
          notes: note,
        },
      });

      const pending = updated.totalAmount.minus(updated.paidAmount);
      return tx.maintenanceBill.update({
        where: { id: billId },
        data: {
          pendingAmount: pending.lessThan(0) ? new Prisma.Decimal(0) : pending,
          isPaid: pending.lessThanOrEqualTo(0),
        },
      });
    });
  }
}
