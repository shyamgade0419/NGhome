import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SystemRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { SocietyId } from '../common/decorators/society-id.decorator';
import { FLAT_MEMBER_ROLE } from '../common/flat-member';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
@Controller('reports')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('outstanding-dues')
  @ApiOperation({ summary: 'Get outstanding dues summary across all flats' })
  async outstandingDues(@SocietyId() societyId: string) {
    const bills = await this.prisma.maintenanceBill.findMany({
      where: { societyId, isPublished: true, isPaid: false },
      include: {
        flat: {
          select: {
            flatCode: true,
            memberships: {
              where: { status: 'ACTIVE', role: FLAT_MEMBER_ROLE },
              take: 1,
              select: { user: { select: { firstName: true, lastName: true } } },
            },
          },
        },
      },
      orderBy: { dueDate: 'asc' },
    });

    const total = bills.reduce((sum, b) => sum + b.pendingAmount.toNumber(), 0);

    // Explicitly serialize Decimal fields so they arrive as numbers, not {s,e,d} objects
    const serialized = bills.map((b) => ({
      id: b.id,
      invoiceNumber: b.invoiceNumber,
      flatCode: b.flatCode,
      dueDate: b.dueDate,
      isPaid: b.isPaid,
      isPublished: b.isPublished,
      baseAmount: b.baseAmount.toNumber(),
      waterCharges: b.waterCharges.toNumber(),
      totalAmount: b.totalAmount.toNumber(),
      paidAmount: b.paidAmount.toNumber(),
      pendingAmount: b.pendingAmount.toNumber(),
      flat: {
        flatCode: b.flat.flatCode,
      },
      residentName: b.flat.memberships[0]?.user
        ? `${b.flat.memberships[0].user.firstName} ${b.flat.memberships[0].user.lastName}`
        : null,
    }));

    return { bills: serialized, totalOutstanding: total };
  }

  @Get('collection-summary')
  @ApiOperation({ summary: 'Monthly collection summary' })
  async collectionSummary(
    @SocietyId() societyId: string,
    @Query('year') year: number,
    @Query('month') month: number,
  ) {
    const period = await this.prisma.billingPeriod.findFirst({
      where: { societyId, periodYear: +year, periodMonth: +month },
    });
    if (!period) return { error: 'Period not found' };

    // Explicitly serialize Prisma Decimal fields — they don't have toJSON() and would
    // otherwise be emitted as raw decimal.js objects ({s,e,d}) which parseFloat() reads as NaN.
    return {
      period: {
        ...period,
        totalBilled: period.totalBilled.toString(),
        totalCollected: period.totalCollected.toString(),
        totalPending: period.totalPending.toString(),
      },
      totalBilled: period.totalBilled.toString(),
      totalCollected: period.totalCollected.toString(),
      totalPending: period.totalPending.toString(),
      collectionRate:
        period.totalBilled.toNumber() > 0
          ? ((period.totalCollected.toNumber() / period.totalBilled.toNumber()) * 100).toFixed(2) + '%'
          : '0%',
    };
  }

  @Get('expense-summary')
  @ApiOperation({ summary: 'Expense summary by category for a period' })
  async expenseSummary(
    @SocietyId() societyId: string,
    @Query('fromDate') fromDate: string,
    @Query('toDate') toDate: string,
  ) {
    const expenses = await this.prisma.expense.findMany({
      where: {
        societyId,
        status: { in: ['APPROVED', 'PAID'] },
        expenseDate: {
          gte: fromDate ? new Date(fromDate) : undefined,
          lte: toDate ? new Date(toDate) : undefined,
        },
      },
      include: { category: { select: { name: true } } },
    });

    const byCategoryMap: Record<string, number> = {};
    let total = 0;

    for (const expense of expenses) {
      const cat = expense.category?.name ?? 'Uncategorized';
      byCategoryMap[cat] = (byCategoryMap[cat] ?? 0) + expense.amount.toNumber();
      total += expense.amount.toNumber();
    }

    // Return as sorted array so the frontend can map() directly
    const byCategory = Object.entries(byCategoryMap)
      .map(([category, amount]) => ({ category, total: amount }))
      .sort((a, b) => b.total - a.total);

    return { byCategory, total, count: expenses.length };
  }

  @Get('monthly-overview')
  @ApiOperation({
    summary:
      'Holistic view of a month\'s spending — Expense categories plus staff salaries combined, ' +
      'since payroll lives in a separate SalaryRecord ledger that expense-summary never touched',
  })
  async monthlyOverview(
    @SocietyId() societyId: string,
    @Query('year') year?: number,
    @Query('month') month?: number,
  ) {
    const now = new Date();
    const targetYear = year ? +year : now.getFullYear();
    const targetMonth = month ? +month : now.getMonth() + 1;
    const from = new Date(targetYear, targetMonth - 1, 1);
    const to = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999);

    const [expenses, salaryAgg] = await Promise.all([
      this.prisma.expense.findMany({
        where: { societyId, status: { in: ['APPROVED', 'PAID'] }, expenseDate: { gte: from, lte: to } },
        include: { category: { select: { name: true } } },
      }),
      this.prisma.salaryRecord.aggregate({
        where: { societyId, salaryMonth: targetMonth, salaryYear: targetYear, status: { in: ['PROCESSED', 'PAID'] } },
        _sum: { netSalary: true },
      }),
    ]);

    const byCategoryMap: Record<string, number> = {};
    let expenseTotal = 0;
    for (const expense of expenses) {
      const cat = expense.category?.name ?? 'Uncategorized';
      byCategoryMap[cat] = (byCategoryMap[cat] ?? 0) + expense.amount.toNumber();
      expenseTotal += expense.amount.toNumber();
    }

    const salaryTotal = salaryAgg._sum.netSalary?.toNumber() ?? 0;
    if (salaryTotal > 0) byCategoryMap['Staff Salaries'] = salaryTotal;

    const byCategory = Object.entries(byCategoryMap)
      .map(([category, amount]) => ({ category, total: amount }))
      .sort((a, b) => b.total - a.total);

    return {
      periodYear: targetYear,
      periodMonth: targetMonth,
      byCategory,
      expenseTotal,
      salaryTotal,
      total: expenseTotal + salaryTotal,
    };
  }

  @Get('account-balances')
  @ApiOperation({ summary: 'Current balances of all accounts' })
  async accountBalances(@SocietyId() societyId: string) {
    const accounts = await this.prisma.account.findMany({
      where: { societyId, isActive: true },
      select: {
        id: true,
        name: true,
        accountType: true,
        currentBalance: true,
        openingBalance: true,
        bankName: true,
      },
      orderBy: { name: 'asc' },
    });
    // Serialize Decimal fields
    return accounts.map((a) => ({
      ...a,
      currentBalance: a.currentBalance.toNumber(),
      openingBalance: a.openingBalance.toNumber(),
    }));
  }
}
