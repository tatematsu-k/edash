import { NextResponse, type NextRequest } from 'next/server';
import { auth } from '@/auth';

/**
 * ルート保護（Next.js 16: middleware.ts → proxy.ts）。
 * - 未ログインは /login へリダイレクト（UX層。実際の認可は各ページ/APIの guard で再確認）。
 * - AUTH_DEV_BYPASS=true のときは素通り（開発用）。
 */
export default async function proxy(req: NextRequest) {
  if (process.env.AUTH_DEV_BYPASS === 'true') {
    return NextResponse.next();
  }
  const session = await auth();
  if (!session) {
    const url = new URL('/login', req.nextUrl);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/teams/:path*', '/members/:path*', '/goals/:path*', '/api/metrics'],
};
