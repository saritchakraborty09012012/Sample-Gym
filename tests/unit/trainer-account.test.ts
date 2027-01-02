import { describe, expect, it } from 'vitest';
import { touchesOwnAdminAccount, trainerAccessMode, trainerEmailProblem } from '@/lib/trainer-account';

describe('trainerAccessMode ("Add to admin" checkbox)', () => {
  it('blank email means profile only, regardless of the checkbox', () => {
    expect(trainerAccessMode('', false)).toBe('none');
    expect(trainerAccessMode('   ', true)).toBe('none');
    expect(trainerAccessMode(null, true)).toBe('none');
    expect(trainerAccessMode(undefined, undefined)).toBe('none');
  });

  it('email with "Add to admin" OFF is a trainer-only login', () => {
    expect(trainerAccessMode('Coach@Example.com', false)).toBe('profile_only');
    expect(trainerAccessMode('coach@example.com', null)).toBe('profile_only');
  });

  it('email with "Add to admin" ON gets admin access', () => {
    expect(trainerAccessMode('coach@example.com', true)).toBe('admin');
    expect(trainerAccessMode('  COACH@example.com ', true)).toBe('admin');
  });
});

describe('trainerEmailProblem', () => {
  it('allows blank (no login) and valid emails', () => {
    expect(trainerEmailProblem('')).toBeNull();
    expect(trainerEmailProblem(null)).toBeNull();
    expect(trainerEmailProblem('coach@example.com')).toBeNull();
  });

  it('rejects malformed emails', () => {
    expect(trainerEmailProblem('not-an-email')).toMatch(/valid email/i);
    expect(trainerEmailProblem('coach@')).toMatch(/valid email/i);
  });
});

describe('touchesOwnAdminAccount (guards for removing admin access from the trainer form)', () => {
  const superActor = { id: 'admin-1', isSuperAdmin: true };
  const normalActor = { id: 'admin-2', isSuperAdmin: false };

  it('blocks removing your own admin access', () => {
    expect(touchesOwnAdminAccount(superActor, { userId: 'admin-1', isSuperAdmin: true }, false)).toMatch(/your own admin access/i);
    expect(touchesOwnAdminAccount(normalActor, { userId: 'admin-2' }, false)).toMatch(/your own admin access/i);
  });

  it('allows keeping admin access or removing someone else as a super admin', () => {
    expect(touchesOwnAdminAccount(superActor, { userId: 'admin-1', isSuperAdmin: true }, true)).toBeNull();
    expect(touchesOwnAdminAccount(superActor, { userId: 'other', isSuperAdmin: false }, false)).toBeNull();
    expect(touchesOwnAdminAccount(superActor, { userId: 'other', isSuperAdmin: true, isLastSuperAdmin: false }, false)).toBeNull();
  });

  it('only a super admin can remove a super admin, and never the last one', () => {
    expect(touchesOwnAdminAccount(normalActor, { userId: 'other', isSuperAdmin: true }, false)).toMatch(/only a super admin/i);
    expect(touchesOwnAdminAccount(superActor, { userId: 'other', isSuperAdmin: true, isLastSuperAdmin: true }, false)).toMatch(/last super admin/i);
  });
});
