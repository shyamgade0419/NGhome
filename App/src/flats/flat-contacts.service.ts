import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FlatContactDto } from './dto/flat-contact.dto';
import { UNREGISTERED_FLAT, contactName } from './flat-contacts';
import { inviteContactId, inviteTokenMatches, makeInviteToken } from './invite-link';

@Injectable()
export class FlatContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Every flat nobody has registered on, with its saved contact and that person's registration link. */
  async list(societyId: string) {
    const [flats, society] = await Promise.all([
      this.prisma.flat.findMany({
        where: { societyId, isActive: true, ...UNREGISTERED_FLAT },
        select: { id: true, flatCode: true, building: { select: { name: true } }, contact: true },
        orderBy: { flatCode: 'asc' },
      }),
      this.prisma.society.findUnique({ where: { id: societyId }, select: { name: true, displayName: true } }),
    ]);
    const societyName = society?.displayName || society?.name || 'your society';
    return flats.map((f) => {
      const c = f.contact;
      const inviteUrl = c ? this.inviteUrl(c) : null;
      return {
        flatId: f.id,
        flatCode: f.flatCode,
        buildingName: f.building?.name ?? null,
        contact: c ? { firstName: c.firstName, lastName: c.lastName, phone: c.phone, residencyType: c.residencyType } : null,
        inviteUrl,
        // Worded here so the web and the phone send the same message.
        inviteMessage: c && inviteUrl
          ? `Hi ${contactName(c)}, please register for flat ${f.flatCode} of ${societyName} on NG Home. This link is only for you: ${inviteUrl}`
          : null,
      };
    });
  }

  async save(societyId: string, flatId: string, actorId: string, dto: FlatContactDto) {
    const flat = await this.prisma.flat.findFirst({ where: { id: flatId, societyId, isActive: true, deletedAt: null }, select: { id: true, flatCode: true } });
    if (!flat) throw new NotFoundException('Flat not found in this society');
    const open = await this.prisma.flat.count({ where: { id: flatId, ...UNREGISTERED_FLAT } });
    if (open === 0) throw new BadRequestException('Someone from this flat has already registered, so their own details are used.');

    const data = { firstName: dto.firstName, lastName: dto.lastName ?? '', phone: dto.phone, residencyType: dto.residencyType ?? 'OWNER' };
    const saved = await this.prisma.flatContact.upsert({
      where: { flatId },
      create: { societyId, flatId, ...data },
      update: data,
    });
    await this.audit(societyId, actorId, saved.id, { flatCode: flat.flatCode, ...data, action: 'FLAT_CONTACT_SAVED' });
    return saved;
  }

  async remove(societyId: string, flatId: string, actorId: string) {
    const existing = await this.prisma.flatContact.findFirst({ where: { flatId, societyId } });
    if (!existing) throw new NotFoundException('No saved contact for this flat');
    await this.prisma.flatContact.delete({ where: { id: existing.id } });
    await this.audit(societyId, actorId, existing.id, { action: 'FLAT_CONTACT_REMOVED' });
  }

  /** What the registration page fills in from a personal link. */
  async readInvite(token: string) {
    const gone = () => new NotFoundException('This link is no longer valid. Ask your society admin for a new one, or register with the invite code.');
    const id = inviteContactId(token);
    if (!id) throw gone();
    const c = await this.prisma.flatContact.findFirst({
      where: { id, flat: { ...UNREGISTERED_FLAT, isActive: true } },
      include: { flat: { select: { flatCode: true } } },
    });
    if (!c || !inviteTokenMatches(token, c)) throw gone();
    const society = await this.prisma.society.findUnique({
      where: { id: c.societyId },
      select: { joinCode: true, isActive: true, deletedAt: true },
    });
    if (!society?.joinCode || !society.isActive || society.deletedAt) throw gone();
    return {
      joinCode: society.joinCode,
      flatId: c.flatId,
      flatCode: c.flat.flatCode,
      firstName: c.firstName,
      lastName: c.lastName,
      phone: c.phone,
      residencyType: c.residencyType,
    };
  }

  private inviteUrl(contact: { id: string; phone: string }): string | null {
    const token = makeInviteToken(contact);
    const base = this.config.get<string>('app.appUrl');
    return token && base ? `${base}/join?invite=${token}` : null;
  }

  private audit(societyId: string, actorId: string, entityId: string, values: Record<string, string>) {
    return this.prisma.auditLog.create({
      data: { societyId, actorId, action: AuditAction.USER_MODIFIED, entityType: 'FlatContact', entityId, newValues: values as Prisma.InputJsonValue },
    });
  }
}
