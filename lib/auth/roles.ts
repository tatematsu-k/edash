export type Role = 'admin' | 'member';

function normalize(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export function isBootstrapAdmin(
  email: string | null | undefined,
  bootstrapEmail: string | null | undefined,
): boolean {
  const normalizedEmail = normalize(email);
  const normalizedBootstrap = normalize(bootstrapEmail);

  if (normalizedEmail === '' || normalizedBootstrap === '') {
    return false;
  }

  return normalizedEmail === normalizedBootstrap;
}

export function resolveRole(opts: {
  email: string | null | undefined;
  memberRole: string | null | undefined;
  bootstrapEmail?: string | null;
}): Role {
  if (isBootstrapAdmin(opts.email, opts.bootstrapEmail)) {
    return 'admin';
  }

  if (normalize(opts.memberRole) === 'admin') {
    return 'admin';
  }

  return 'member';
}
