/**
 * D-061: pure rules for trainer logins and the "Add to admin" checkbox on the trainer form.
 * - Email blank: public trainer profile only (no login).
 * - Email set, Add to admin OFF: trainer-only login that opens just the trainer profile.
 * - Email set, Add to admin ON: same email gets the normal admin invite (permissions/super-admin rules).
 */
import { isValidEmail, normalizeEmail } from './account-rules';

export type TrainerAccessMode = 'none' | 'profile_only' | 'admin';

export function trainerAccessMode(email: string | null | undefined, addToAdmin: boolean | null | undefined): TrainerAccessMode {
  const e = normalizeEmail(email || '');
  if (!e) return 'none';
  return addToAdmin ? 'admin' : 'profile_only';
}

export function trainerEmailProblem(email: string | null | undefined): string | null {
  const e = normalizeEmail(email || '');
  if (!e) return null;
  return isValidEmail(e) ? null : 'Enter a valid email address.';
}

/** Whether changing admin access through the trainer form touches the signed-in admin's own account. */
export function touchesOwnAdminAccount(
  actor: { id: string; isSuperAdmin: boolean },
  target: { userId?: string | null; isSuperAdmin?: boolean; isLastSuperAdmin?: boolean },
  nextAddToAdmin: boolean,
): string | null {
  const isSelf = Boolean(target.userId && target.userId === actor.id);
  if (isSelf && !nextAddToAdmin) return 'You cannot remove your own admin access from the trainer form.';
  if (target.isSuperAdmin && !nextAddToAdmin) {
    if (!actor.isSuperAdmin) return 'Only a super admin can remove a super admin.';
    if (target.isLastSuperAdmin) return 'You cannot remove the last super admin.';
  }
  return null;
}
