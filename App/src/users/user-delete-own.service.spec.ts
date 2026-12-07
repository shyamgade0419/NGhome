import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { UserDeleteService } from './user-delete.service';

describe('UserDeleteService.deleteOwnAccount', () => {
  const ME = 'user-1';
  let hash: string;
  beforeAll(async () => {
    hash = await argon2.hash('correct-horse');
  });

  function build(over: { user?: Record<string, unknown> | null; otherAdmins?: number } = {}) {
    const user =
      over.user === undefined
        ? {
            id: ME,
            email: 'Anil@Example.com',
            passwordHash: hash,
            isPlatformAdmin: false,
            memberships: [{ role: 'RESIDENT', status: 'ACTIVE', societyId: 's1', society: { name: 'Green', displayName: null, deletedAt: null } }],
          }
        : over.user;
    const del = () => ({ deleteMany: jest.fn().mockResolvedValue({ count: 0 }) });
    const tx: Record<string, any> = {
      refreshToken: del(), pushToken: del(), passwordResetToken: del(), conversationParticipant: del(),
      societyMembership: { ...del(), count: jest.fn().mockResolvedValue(over.otherAdmins ?? 1) },
      notificationRecord: del(), directMessage: del(),
      maintenanceRequest: { updateMany: jest.fn().mockResolvedValue({}) },
      user: { findFirst: jest.fn().mockResolvedValue(user), update: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { ...tx, $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
    return { svc: new UserDeleteService(prisma as never), tx };
  }

  it('erases the person but keeps the row, so the society’s records stay', async () => {
    const { svc, tx } = build();
    await svc.deleteOwnAccount(ME, 'correct-horse');
    const data = tx.user.update.mock.calls[0][0].data;
    expect(tx.user.update.mock.calls[0][0].where).toEqual({ id: ME });
    expect(data).toMatchObject({ phone: null, firstName: 'Deleted', lastName: 'user', isActive: false, emailVerified: false, phoneVerified: false });
    expect(data.email).toBe(`deleted-${ME}@deleted.invalid`);
    expect(data.deletedAt).toBeInstanceOf(Date);
    expect(data.passwordHash).not.toBe(hash);
  });

  it('revokes every sign-in and phone registration and removes memberships and messages', async () => {
    const { svc, tx } = build();
    await svc.deleteOwnAccount(ME, 'correct-horse');
    expect(tx.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { userId: ME } });
    expect(tx.pushToken.deleteMany).toHaveBeenCalledWith({ where: { userId: ME } });
    expect(tx.passwordResetToken.deleteMany).toHaveBeenCalledWith({ where: { userId: ME } });
    expect(tx.societyMembership.deleteMany).toHaveBeenCalledWith({ where: { userId: ME } });
    expect(tx.directMessage.deleteMany).toHaveBeenCalledWith({ where: { senderId: ME } });
    expect(tx.notificationRecord.deleteMany).toHaveBeenCalledWith({ where: { userId: ME } });
    expect(tx.maintenanceRequest.updateMany).toHaveBeenCalledWith({ where: { assignedToId: ME }, data: { assignedToId: null } });
  });

  it('keeps no personal details in the audit record', async () => {
    const { svc, tx } = build();
    await svc.deleteOwnAccount(ME, 'correct-horse');
    const row = tx.auditLog.create.mock.calls[0][0].data;
    expect(row).toMatchObject({ actorId: ME, entityId: ME, action: 'USER_DELETED', oldValues: { email: 'An***@Example.com' } });
    expect(JSON.stringify(row)).not.toContain('Anil@Example.com');
  });

  it('refuses a wrong password and changes nothing', async () => {
    const { svc, tx } = build();
    await expect(svc.deleteOwnAccount(ME, 'nope')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.refreshToken.deleteMany).not.toHaveBeenCalled();
  });

  it('says 404 for an account that is gone or already deleted', async () => {
    const { svc } = build({ user: null });
    await expect(svc.deleteOwnAccount(ME, 'correct-horse')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('will not delete a platform admin', async () => {
    const { svc, tx } = build({ user: { id: ME, email: 'a@b.com', passwordHash: hash, isPlatformAdmin: true, memberships: [] } });
    await expect(svc.deleteOwnAccount(ME, 'correct-horse')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('refuses the only admin of a live society and says what to do', async () => {
    const admin = { id: ME, email: 'a@b.com', passwordHash: hash, isPlatformAdmin: false,
      memberships: [{ role: 'SOCIETY_ADMIN', status: 'ACTIVE', societyId: 's1', society: { name: 'Green', displayName: 'Green Park', deletedAt: null } }] };
    const { svc, tx } = build({ user: admin, otherAdmins: 0 });
    await expect(svc.deleteOwnAccount(ME, 'correct-horse')).rejects.toThrow(/only admin of Green Park/);
    expect(tx.user.update).not.toHaveBeenCalled();
    const { svc: svc2, tx: tx2 } = build({ user: admin, otherAdmins: 1 });
    await svc2.deleteOwnAccount(ME, 'correct-horse');
    expect(tx2.user.update).toHaveBeenCalled();
  });
});
