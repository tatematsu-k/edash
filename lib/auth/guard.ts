import { auth } from '@/auth';
import type { Role } from '@/lib/auth/roles';

/**
 * 認証済みユーザー(Viewer)の取得とガード。
 *
 * 開発用バイパス: AUTH_DEV_BYPASS=true のとき OneLogin を経由せず
 * ダミーの管理者セッションを返す（IDP credentials なしでブラウザ確認するため）。
 * 本番では絶対に有効化しないこと。
 */

export interface Viewer {
  email: string | null;
  role: Role;
  login: string | null;
}

function devBypassViewer(): Viewer | null {
  if (process.env.AUTH_DEV_BYPASS !== 'true') return null;
  const email = process.env.EDASH_BOOTSTRAP_ADMIN_EMAIL ?? 'alice@example.com';
  return { email, role: 'admin', login: 'alice' };
}

export async function getViewer(): Promise<Viewer | null> {
  const bypass = devBypassViewer();
  if (bypass) return bypass;

  const session = await auth();
  if (!session?.user?.email) return null;
  return {
    email: session.user.email,
    role: session.user.role ?? 'member',
    login: session.user.login ?? null,
  };
}

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new Error('UNAUTHENTICATED');
  return viewer;
}

export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireViewer();
  if (viewer.role !== 'admin') throw new Error('FORBIDDEN: admin role required');
  return viewer;
}
