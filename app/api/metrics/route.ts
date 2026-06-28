import { type NextRequest } from 'next/server';
import { getViewer } from '@/lib/auth/guard';
import { getDashboardData } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) {
    return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  }

  const repo = req.nextUrl.searchParams.get('repo');
  const team = req.nextUrl.searchParams.get('team');
  const repoId = repo && !Number.isNaN(Number(repo)) ? Number(repo) : undefined;
  const teamId = team && !Number.isNaN(Number(team)) ? Number(team) : undefined;
  const data = await getDashboardData({ repoId, teamId });
  return Response.json(data);
}
