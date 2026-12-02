import { inviteContactId, inviteTokenMatches, makeInviteToken } from './invite-link';

const env = { JWT_ACCESS_SECRET: 'a-test-secret-of-enough-length' } as NodeJS.ProcessEnv;
const contact = { id: '11111111-2222-3333-4444-555555555555', phone: '+919876543210' };

describe('flat invite link', () => {
  const token = makeInviteToken(contact, env) as string;

  it('opens the contact it was made for', () => {
    expect(inviteContactId(token)).toBe(contact.id);
    expect(inviteTokenMatches(token, contact, env)).toBe(true);
  });

  it('dies when the phone number is corrected', () => {
    expect(inviteTokenMatches(token, { ...contact, phone: '+919000000000' }, env)).toBe(false);
  });

  it('rejects an altered or made-up token', () => {
    const altered = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
    expect(inviteTokenMatches(altered, contact, env)).toBe(false);
    expect(inviteContactId('not-a-token')).toBeNull();
  });

  it('makes no link when the server has no secret', () => {
    expect(makeInviteToken(contact, {} as NodeJS.ProcessEnv)).toBeNull();
  });
});
