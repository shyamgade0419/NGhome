import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SystemRole } from '@prisma/client';
import { FlatContactsService } from './flat-contacts.service';
import { FlatContactDto } from './dto/flat-contact.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SocietyId } from '../common/decorators/society-id.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

@ApiTags('Flat contacts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Roles(SystemRole.SOCIETY_ADMIN)
@Controller('flat-contacts')
export class FlatContactsController {
  constructor(private readonly contacts: FlatContactsService) {}

  @Get()
  @ApiOperation({ summary: 'Flats nobody has registered on, with their saved contacts (admin)' })
  list(@SocietyId() societyId: string) {
    return this.contacts.list(societyId);
  }

  @Put(':flatId')
  @ApiOperation({ summary: 'Save the name and phone for an unregistered flat (admin)' })
  save(@SocietyId() societyId: string, @Param('flatId') flatId: string, @CurrentUser() user: AuthenticatedUser, @Body() dto: FlatContactDto) {
    return this.contacts.save(societyId, flatId, user.id, dto);
  }

  @Delete(':flatId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a saved contact (admin)' })
  remove(@SocietyId() societyId: string, @Param('flatId') flatId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.contacts.remove(societyId, flatId, user.id);
  }
}

@ApiTags('Flat contacts')
@Controller('invites')
export class InvitesController {
  constructor(private readonly contacts: FlatContactsService) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get(':token')
  @ApiOperation({ summary: 'Details behind a personal registration link (public; the signed link is the gate)' })
  read(@Param('token') token: string) {
    return this.contacts.readInvite(token);
  }
}
