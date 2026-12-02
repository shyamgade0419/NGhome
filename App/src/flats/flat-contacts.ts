import { PrismaService } from '../prisma/prisma.service';
import { FLAT_MEMBER_ROLE } from '../common/flat-member';

/** Flats nobody who counts has registered on: the only ones a saved contact stands in for. */
export const UNREGISTERED_FLAT = { deletedAt: null, memberships: { none: { status: 'ACTIVE' as const, role: FLAT_MEMBER_ROLE } } };

/** The saved contact of each unregistered flat among `flatIds` (every one in the society when not given). */
export async function savedContacts(prisma: PrismaService, societyId: string, flatIds?: string[]) {
  const rows = await prisma.flatContact.findMany({
    where: { societyId, ...(flatIds ? { flatId: { in: flatIds } } : {}), flat: UNREGISTERED_FLAT },
  });
  return new Map(rows.map((r) => [r.flatId, r]));
}

export const contactName = (c: { firstName: string; lastName: string }): string => `${c.firstName} ${c.lastName}`.trim();
