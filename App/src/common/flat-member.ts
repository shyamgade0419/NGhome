import { SystemRole } from '@prisma/client';

/**
 * Which memberships count as belonging to a flat, for its bills, messages and money notices.
 *
 * Not just RESIDENT: an admin, committee member or accountant who has a flat keeps that one membership row with
 * their own role (see UsersService.assignFlat), and their flat owes maintenance like any other. A gate guard is
 * never a flat's contact, the same rule visitor and delivery alerts follow.
 */
export const FLAT_MEMBER_ROLE = { not: SystemRole.SECURITY_GUARD };
