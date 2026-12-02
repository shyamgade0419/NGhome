import { WhatsappService } from '../whatsapp/whatsapp.service';
import { FlatContactsService } from './flat-contacts.service';
import { makeInviteToken } from './invite-link';

const CONTACT = {
  id: '11111111-2222-3333-4444-555555555555', societyId: 's1', flatId: 'f2',
  firstName: 'Ravi', lastName: 'Kumar', phone: '9876543210', residencyType: 'OWNER', createdAt: new Date(),
};

describe('who a flat is messaged through', () => {
  const member = {
    flatId: 'f1', userId: 'u1', residencyType: 'OWNER', isPrimary: true, joinedAt: new Date(),
    user: { firstName: 'Anil', lastName: 'T', phone: '9966755333' },
  };
  const prisma = {
    societyMembership: { findMany: jest.fn().mockResolvedValue([member]) },
    flatContact: { findMany: jest.fn().mockResolvedValue([CONTACT]) },
  };
  const service = Object.assign(Object.create(WhatsappService.prototype), { prisma });

  it('uses the registered person, and the saved contact for a flat nobody has registered on', async () => {
    const contacts = await service.contactsOf('s1', ['f1', 'f2']);
    expect(contacts.get('f1')).toMatchObject({ userId: 'u1', name: 'Anil T' });
    expect(contacts.get('f2')).toMatchObject({ userId: null, name: 'Ravi Kumar' });
  });

  it('only ever asks for saved contacts of flats with no active member', async () => {
    await service.contactsOf('s1', ['f1', 'f2']);
    expect(prisma.flatContact.findMany.mock.calls[0][0].where.flat.memberships.none).toMatchObject({ status: 'ACTIVE' });
  });
});

describe('the personal registration link', () => {
  const env = process.env.JWT_ACCESS_SECRET;
  beforeAll(() => { process.env.JWT_ACCESS_SECRET = 'a-test-secret-of-enough-length'; });
  afterAll(() => { process.env.JWT_ACCESS_SECRET = env; });

  const make = (found: unknown) => {
    const prisma = {
      flatContact: { findFirst: jest.fn().mockResolvedValue(found) },
      society: { findUnique: jest.fn().mockResolvedValue({ joinCode: 'ABCD-1234', isActive: true, deletedAt: null }) },
    };
    return new FlatContactsService(prisma as never, {} as never);
  };

  it('returns what the registration page fills in', async () => {
    const token = makeInviteToken(CONTACT) as string;
    await expect(make({ ...CONTACT, flat: { flatCode: '102' } }).readInvite(token)).resolves.toMatchObject({
      joinCode: 'ABCD-1234', flatId: 'f2', flatCode: '102', firstName: 'Ravi', phone: '9876543210',
    });
  });

  it('gives nothing once the contact is gone or the number was changed', async () => {
    const token = makeInviteToken(CONTACT) as string;
    await expect(make(null).readInvite(token)).rejects.toThrow('no longer valid');
    await expect(make({ ...CONTACT, phone: '9000000000', flat: { flatCode: '102' } }).readInvite(token)).rejects.toThrow('no longer valid');
  });
});
