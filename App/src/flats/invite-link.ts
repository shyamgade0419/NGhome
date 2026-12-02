/**
 * The personal registration link for a flat's saved contact. Opening it fills in the flat, name and phone.
 *
 * It carries the contact's id and a signature only the server can make, so it cannot be guessed or altered. The phone
 * number is part of what is signed: correcting the number kills the link that went to the old one. Removing the contact
 * (which registering does) kills it too.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { receiptSecret } from '../receipts/receipt-link';

const signature = (id: string, phone: string, secret: string): string =>
  createHmac('sha256', secret).update(`flat-invite:${id}:${phone}`).digest('base64url').slice(0, 22);

export function makeInviteToken(contact: { id: string; phone: string }, env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = receiptSecret(env);
  return secret ? `${contact.id}.${signature(contact.id, contact.phone, secret)}` : null;
}

/** The contact id a token names. It is not proof of anything until inviteTokenMatches says so. */
export function inviteContactId(token: string): string | null {
  const m = /^([0-9a-f-]{36})\.[A-Za-z0-9_-]{22}$/.exec(token);
  return m ? m[1] : null;
}

export function inviteTokenMatches(token: string, contact: { id: string; phone: string }, env: NodeJS.ProcessEnv = process.env): boolean {
  const want = makeInviteToken(contact, env);
  if (!want || want.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(want), Buffer.from(token));
}
