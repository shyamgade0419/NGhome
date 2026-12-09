import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { isMonthlyReport, residentView, saveMonthlyReport, type MonthlyReport } from './monthly-report';

@Injectable()
export class StatementsService {
  constructor(private readonly prisma: PrismaService) {}

  // publishedById is accepted for symmetry with publish() below and because
  // the controller already has the actor's id here, but MonthlyStatement has
  // no field to record who generated it — kept, not persisted; not this
  // audit's call to add a schema field for it.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async generateStatement(societyId: string, periodId: string, publishedById: string) {
    const period = await this.prisma.billingPeriod.findFirst({
      where: { id: periodId, societyId },
    });
    if (!period) throw new NotFoundException('Billing period not found');

    // Aggregate financial data for the period
    const [totalExpenses, totalSalaries] = await Promise.all([
      this.prisma.expense.aggregate({
        where: { societyId, status: 'PAID', expenseDate: { gte: period.startDate, lte: period.endDate } },
        _sum: { amount: true },
      }),
      this.prisma.salaryRecord.aggregate({
        where: {
          societyId,
          status: 'PAID',
          salaryMonth: period.periodMonth,
          salaryYear: period.periodYear,
        },
        _sum: { netSalary: true },
      }),
    ]);

    const expenseSum = totalExpenses._sum.amount?.toNumber() ?? 0;
    const salarySum = totalSalaries._sum.netSalary?.toNumber() ?? 0;

    return this.prisma.monthlyStatement.upsert({
      where: { billingPeriodId: periodId },
      create: {
        societyId,
        billingPeriodId: periodId,
        title: `Statement ${period.periodMonth}/${period.periodYear}`,
        periodYear: period.periodYear,
        periodMonth: period.periodMonth,
        totalMaintenance: period.totalBilled,
        totalCollected: period.totalCollected,
        totalPending: period.totalPending,
        totalExpenses: new Prisma.Decimal(expenseSum),
        totalSalaries: new Prisma.Decimal(salarySum),
        content: {} as Prisma.InputJsonValue,
      },
      update: {
        totalMaintenance: period.totalBilled,
        totalCollected: period.totalCollected,
        totalPending: period.totalPending,
        totalExpenses: new Prisma.Decimal(expenseSum),
        totalSalaries: new Prisma.Decimal(salarySum),
      },
    });
  }

  async publish(societyId: string, statementId: string, publishedById: string) {
    const stmt = await this.prisma.monthlyStatement.findFirst({
      where: { id: statementId, societyId },
    });
    if (!stmt) throw new NotFoundException('Statement not found');

    return this.prisma.monthlyStatement.update({
      where: { id: statementId },
      data: { isPublished: true, publishedAt: new Date(), publishedById },
    });
  }

  /**
   * The monthly report of a closed month. It is written down when the month is closed; a month closed before reports existed
   * gets its report the first time it is asked for (with that day's balances, which the report says). A month that is not
   * closed has none, for anyone.
   */
  async monthlyReport(societyId: string, periodId: string, forResident: boolean): Promise<MonthlyReport> {
    const period = await this.prisma.billingPeriod.findFirst({ where: { id: periodId, societyId, kind: 'REGULAR' } });
    if (!period) throw new NotFoundException('Billing period not found');
    if (period.status !== 'CLOSED') {
      throw new BadRequestException('The monthly report is available once the month is closed.');
    }
    const stored = await this.prisma.monthlyStatement.findUnique({ where: { billingPeriodId: periodId }, select: { content: true } });
    const report = isMonthlyReport(stored?.content)
      ? stored.content
      : await saveMonthlyReport(this.prisma, societyId, period, period.closedById);
    return forResident ? residentView(report) : report;
  }

  async findAll(societyId: string, forResident = false) {
    return this.prisma.monthlyStatement.findMany({
      where: {
        societyId,
        ...(forResident ? { isPublished: true } : {}),
      },
      orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
    });
  }

  async findOne(societyId: string, id: string, forResident = false) {
    const where: Prisma.MonthlyStatementWhereInput = { id, societyId };
    if (forResident) where.isPublished = true;

    const stmt = await this.prisma.monthlyStatement.findFirst({ where });
    if (!stmt) throw new NotFoundException('Statement not found');
    return stmt;
  }
}
