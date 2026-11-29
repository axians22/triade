import type { UserRole } from '../generated/prisma/client.js';

/** True when changing a `from` user to `to` would leave no admin (`admins` counts the admins now). */
export function removesLastAdmin(from: UserRole, to: UserRole, admins: number): boolean {
  return from === 'admin' && to !== 'admin' && admins <= 1;
}
