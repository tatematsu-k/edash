import { describe, it, expect } from 'vitest';
import { isBootstrapAdmin, resolveRole, type Role } from './roles';

describe('isBootstrapAdmin', () => {
  it('returns true on exact match', () => {
    expect(isBootstrapAdmin('admin@example.com', 'admin@example.com')).toBe(true);
  });

  it('returns true ignoring case differences', () => {
    expect(isBootstrapAdmin('Admin@Example.com', 'admin@example.COM')).toBe(true);
  });

  it('returns true ignoring surrounding whitespace', () => {
    expect(isBootstrapAdmin('  admin@example.com  ', '\tadmin@example.com\n')).toBe(true);
  });

  it('returns false when emails do not match', () => {
    expect(isBootstrapAdmin('user@example.com', 'admin@example.com')).toBe(false);
  });

  it('returns false when email is empty', () => {
    expect(isBootstrapAdmin('', 'admin@example.com')).toBe(false);
    expect(isBootstrapAdmin('   ', 'admin@example.com')).toBe(false);
  });

  it('returns false when bootstrapEmail is empty', () => {
    expect(isBootstrapAdmin('admin@example.com', '')).toBe(false);
    expect(isBootstrapAdmin('admin@example.com', '   ')).toBe(false);
  });

  it('returns false when both are null', () => {
    expect(isBootstrapAdmin(null, null)).toBe(false);
  });

  it('returns false for null/undefined inputs', () => {
    expect(isBootstrapAdmin(undefined, 'admin@example.com')).toBe(false);
    expect(isBootstrapAdmin('admin@example.com', undefined)).toBe(false);
    expect(isBootstrapAdmin(null, 'admin@example.com')).toBe(false);
    expect(isBootstrapAdmin('admin@example.com', null)).toBe(false);
  });
});

describe('resolveRole', () => {
  it('returns admin when bootstrap email matches', () => {
    const role: Role = resolveRole({
      email: 'admin@example.com',
      memberRole: 'member',
      bootstrapEmail: 'admin@example.com',
    });
    expect(role).toBe('admin');
  });

  it('returns admin when memberRole is admin', () => {
    expect(
      resolveRole({ email: 'user@example.com', memberRole: 'admin' }),
    ).toBe('admin');
  });

  it('returns admin when memberRole is ADMIN (uppercase)', () => {
    expect(
      resolveRole({ email: 'user@example.com', memberRole: '  ADMIN  ' }),
    ).toBe('admin');
  });

  it('returns member when memberRole is member', () => {
    expect(
      resolveRole({ email: 'user@example.com', memberRole: 'member' }),
    ).toBe('member');
  });

  it('returns member when memberRole is null', () => {
    expect(
      resolveRole({ email: 'user@example.com', memberRole: null }),
    ).toBe('member');
  });

  it('returns member when bootstrap does not match and memberRole is null', () => {
    expect(
      resolveRole({
        email: 'user@example.com',
        memberRole: null,
        bootstrapEmail: 'admin@example.com',
      }),
    ).toBe('member');
  });

  it('prioritizes bootstrap match over memberRole', () => {
    expect(
      resolveRole({
        email: 'admin@example.com',
        memberRole: 'member',
        bootstrapEmail: 'ADMIN@example.com',
      }),
    ).toBe('admin');
  });
});
