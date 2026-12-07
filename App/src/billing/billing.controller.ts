import {
  NotFoundException,
  Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { SystemRole } from '@prisma/client';
import { BillingService } from './billing.service';
import { LateFeeService } from './late-fee.service';
import { WhatsappRemindDto } from './dto/whatsapp-remind.dto';
import { WaiveLateFeeDto } from './dto/waive-late-fee.dto';
import { CreateBillingPeriodDto } from './dto/create-billing-period.dto';
import { AdjustBillDto } from './dto/adjust-bill.dto';
import { BillNotesDto } from './dto/bill-notes.dto';
import { ChangeDueDateDto } from './dto/change-due-date.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SocietyId } from '../common/decorators/society-id.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

@ApiTags('Billing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('billing')
export class BillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly lateFees: LateFeeService,
  ) {}

  // ── Admin: Period management ──────────────────────────────────────────────

  @Post('periods')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Create a new billing period' })
  createPeriod(@SocietyId() societyId: string, @Body() dto: CreateBillingPeriodDto) {
    return this.billingService.createPeriod(societyId, dto);
  }

  @Get('periods')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({ summary: 'List all billing periods' })
  findPeriods(
    @SocietyId() societyId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 12,
  ) {
    return this.billingService.findPeriods(societyId, +page, +limit);
  }

  /**
   * Returns published billing periods — no admin role required so residents
   * can fetch the period list for the Society Maintenance Statement page.
   * MUST be declared before @Get('periods/:periodId') or NestJS will treat
   * the literal string "published" as the :periodId parameter value.
   */
  @Get('periods/published')
  @ApiOperation({ summary: 'List published billing periods (all society members)' })
  listPublishedPeriods(@SocietyId() societyId: string) {
    return this.billingService.listPublishedPeriods(societyId);
  }

  @Get('periods/:periodId')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Get billing period by ID' })
  findPeriod(@SocietyId() societyId: string, @Param('periodId') periodId: string) {
    return this.billingService.findPeriod(societyId, periodId);
  }

  @Delete('periods/:periodId')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Delete a billing period — only while it has no bills, payments, readings or statement' })
  deletePeriod(
    @SocietyId() societyId: string,
    @Param('periodId') periodId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.billingService.deletePeriod(societyId, periodId, user.id);
  }

  @Patch('periods/:periodId/due-date')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN)
  @ApiOperation({ summary: 'Correct the due date (admin only); late fines charged against the old date are removed' })
  changeDueDate(
    @SocietyId() societyId: string,
    @Param('periodId') periodId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangeDueDateDto,
  ) {
    return this.billingService.changeDueDate(societyId, periodId, dto.dueDate, user.id);
  }

  @Post('periods/:periodId/generate')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Generate/recalculate bills for a period' })
  generateBills(
    @SocietyId() societyId: string,
    @Param('periodId') periodId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.billingService.generateBills(societyId, periodId, user.id);
  }

  @Post('periods/:periodId/publish')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Publish bills to residents' })
  publishPeriod(
    @SocietyId() societyId: string,
    @Param('periodId') periodId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.billingService.publishPeriod(societyId, periodId, user.id);
  }

  @Get('reminder-template')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'The wording of the payment reminder, the default, and the placeholders it may use' })
  reminderTemplate(@SocietyId() societyId: string) {
    return this.billingService.getReminderTemplate(societyId);
  }

  @Get('periods/:periodId/reminders')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Every unpaid flat with who to remind (tenant, else owner) and the reminder worded from the template' })
  reminders(@SocietyId() societyId: string, @Param('periodId') periodId: string) {
    return this.billingService.getReminders(societyId, periodId);
  }

  @Post('periods/:periodId/whatsapp-remind')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: "Queue a WhatsApp reminder, from the society's own linked number, for every unpaid flat (or the given bills), in batches" })
  whatsappRemind(@SocietyId() societyId: string, @Param('periodId') periodId: string, @Body() dto: WhatsappRemindDto) {
    return this.billingService.sendWhatsappReminders(societyId, periodId, dto.billIds);
  }

  @Post('periods/:periodId/remind')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Send an in-app and phone-alert reminder to every unpaid flat' })
  remind(@SocietyId() societyId: string, @Param('periodId') periodId: string) {
    return this.billingService.sendReminders(societyId, periodId);
  }

  @Post('periods/:periodId/close')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN)
  @ApiOperation({ summary: 'Close a billing period (admin only)' })
  closePeriod(
    @SocietyId() societyId: string,
    @Param('periodId') periodId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.billingService.closePeriod(societyId, periodId, user.id);
  }

  @Get('periods/:periodId/report')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Get full period report with all bills + line items (for PDF download)' })
  getPeriodReport(@SocietyId() societyId: string, @Param('periodId') periodId: string) {
    return this.billingService.getPeriodReport(societyId, periodId);
  }

  @Get('periods/:periodId/statement')
  @ApiOperation({ summary: 'Comprehensive monthly maintenance statement — accessible to all society members (residents see all flats for transparency)' })
  getPeriodStatement(@SocietyId() societyId: string, @Param('periodId') periodId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.billingService.getPeriodStatement(societyId, periodId, user.currentRole);
  }

  @Get('periods/:periodId/bills')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({ summary: 'List all bills in a period' })
  findBillsByPeriod(
    @SocietyId() societyId: string,
    @Param('periodId') periodId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 50,
  ) {
    return this.billingService.findBillsByPeriod(societyId, periodId, +page, +limit);
  }

  // Open to every member, but only the admin and accountant may read any flat's bill: everyone else gets their own
  // flat's published bill. Installed phone apps up to 1.3.27 open a resident's bill through this address.
  @Get('bills/:billId')
  @ApiOperation({ summary: 'Get a specific bill (admin and accountant: any; others: their own flat\'s)' })
  findBill(@SocietyId() societyId: string, @CurrentUser() user: AuthenticatedUser, @Param('billId') billId: string) {
    const anyFlat =
      user.isPlatformAdmin || user.currentRole === SystemRole.SOCIETY_ADMIN || user.currentRole === SystemRole.SOCIETY_ACCOUNTANT;
    return anyFlat ? this.billingService.findBillById(societyId, billId) : this.findOwnBill(societyId, user, billId);
  }

  /** Run the late-fine pass now, instead of waiting for the hourly one. */
  @Post('late-fees/apply')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Add the late fine to every bill that is past its due date and grace days' })
  applyLateFees(@SocietyId() societyId: string) {
    return this.lateFees.applyForSociety(societyId);
  }

  @Post('bills/:billId/waive-late-fee')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN)
  @ApiOperation({ summary: 'Waive the late fine on one bill (admin only, with a reason)' })
  waiveLateFee(
    @SocietyId() societyId: string,
    @Param('billId') billId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: WaiveLateFeeDto,
  ) {
    return this.lateFees.waive(societyId, billId, user.id, dto.reason.trim());
  }

  @Patch('bills/:billId/notes')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Set a per-flat note on a maintenance bill (visible to all society members on the statement)' })
  updateBillNotes(
    @SocietyId() societyId: string,
    @Param('billId') billId: string,
    @Body() body: BillNotesDto,
  ) {
    return this.billingService.updateBillNotes(societyId, billId, body.notes);
  }

  @Patch('bills/:billId/adjust')
  @UseGuards(RolesGuard)
  @Roles(SystemRole.SOCIETY_ADMIN, SystemRole.SOCIETY_ACCOUNTANT)
  @ApiOperation({ summary: 'Adjust a bill amount (before publishing)' })
  adjustBill(
    @SocietyId() societyId: string,
    @Param('billId') billId: string,
    @Body() body: AdjustBillDto,
  ) {
    return this.billingService.adjustBill(societyId, billId, body.adjustment, body.note);
  }

  // ── Resident: View own bills ──────────────────────────────────────────────

  /** What the resident's flat has paid ahead, and how it has been used. */
  @Get('my-credit')
  @ApiOperation({ summary: 'Resident: advance credit paid ahead by the flat, and its recent movements' })
  getMyCredit(@SocietyId() societyId: string, @CurrentUser() user: AuthenticatedUser) {
    if (!user.flatId) return { balance: '0', entries: [] };
    return this.billingService.getFlatCredit(societyId, user.flatId);
  }

  @Get('my-bills')
  @ApiOperation({ summary: 'Resident: Get own bills' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  findMyBills(
    @SocietyId() societyId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page = 1,
    @Query('limit') limit = 12,
  ) {
    if (!user.flatId) return { data: [], meta: {} };
    return this.billingService.findMyBills(societyId, user.flatId, +page, +limit);
  }

  /**
   * MUST be declared before @Get('my-bills/:billId') or NestJS will treat
   * the literal string "preview" as the :billId parameter value.
   */
  @Get('my-bills/preview')
  @ApiOperation({ summary: 'Resident: Preview next bill before the period is published' })
  previewMyBill(@SocietyId() societyId: string, @CurrentUser() user: AuthenticatedUser) {
    if (!user.flatId) return null;
    return this.billingService.previewMyBill(societyId, user.flatId);
  }

  @Get('my-bills/:billId')
  @ApiOperation({ summary: 'Resident: Get a specific bill' })
  findMyBill(
    @SocietyId() societyId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('billId') billId: string,
  ) {
    return this.findOwnBill(societyId, user, billId);
  }

  // Without a flat there is no "own bill". Passing no flat on would read ANY bill of the society.
  private findOwnBill(societyId: string, user: AuthenticatedUser, billId: string) {
    if (!user.flatId) throw new NotFoundException('Bill not found');
    return this.billingService.findBillById(societyId, billId, user.flatId);
  }
}
