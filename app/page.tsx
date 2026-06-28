import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getViewer } from '@/lib/auth/guard';
import { getDashboardData } from '@/lib/dashboard';
import { ScopeFilter } from '@/components/ScopeFilter';
import { ThroughputPanel } from '@/components/panels/ThroughputPanel';
import { CycleTimePanel } from '@/components/panels/CycleTimePanel';
import { QualityPanel } from '@/components/panels/QualityPanel';
import { CollaborationPanel } from '@/components/panels/CollaborationPanel';
import { StatCard } from '@/components/panels/Panel';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ repo?: string; team?: string }>;
}) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');

  const params = await searchParams;
  const repoId =
    params.repo && !Number.isNaN(Number(params.repo)) ? Number(params.repo) : undefined;
  const teamId =
    params.team && !Number.isNaN(Number(params.team)) ? Number(params.team) : undefined;

  const data = await getDashboardData({ repoId, teamId });
  const empty = data.totals.prs === 0;

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">edash</h1>
          <p className="text-sm text-slate-500">
            エンジニアチームの健全性を「鏡」として映すダッシュボード — 評価ではなく、
            プロセスの詰まりを一緒に見つけるために。
          </p>
        </div>
        <div className="flex items-center gap-3">
          <nav className="flex gap-3 text-sm text-blue-600">
            <Link href="/goals" className="underline">目標</Link>
            {viewer.role === 'admin' && (
              <>
                <Link href="/teams" className="underline">チーム管理</Link>
                <Link href="/members" className="underline">メンバー管理</Link>
              </>
            )}
          </nav>
          <ScopeFilter
            repos={data.repos}
            teams={data.teams}
            selectedRepoId={data.filterRepoId}
            selectedTeamId={data.filterTeamId}
          />
        </div>
      </header>

      {empty ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">
          <p className="mb-2 font-medium">データがありません。</p>
          <p className="text-sm">
            <code className="rounded bg-slate-100 px-1.5 py-0.5">make seed</code>{' '}
            でデモデータを投入するか、
            <code className="rounded bg-slate-100 px-1.5 py-0.5">make sync</code>{' '}
            でGitHubから収集してください。
          </p>
        </div>
      ) : (
        <>
          <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="PR数" value={`${data.totals.prs}`} />
            <StatCard label="マージ済" value={`${data.totals.merged}`} />
            <StatCard label="オープン" value={`${data.totals.open}`} />
            <StatCard label="レビュー" value={`${data.totals.reviews}`} />
            <StatCard label="コメント" value={`${data.totals.comments}`} />
            <StatCard label="貢献者" value={`${data.totals.contributors}`} />
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <ThroughputPanel data={data.throughput} />
            <CycleTimePanel
              cycleTime={data.cycleTime}
              firstReviewLatency={data.firstReviewLatency}
            />
            <QualityPanel
              sizeDistribution={data.sizeDistribution}
              usefulness={data.usefulness}
            />
            <CollaborationPanel concentration={data.concentration} />
          </div>
        </>
      )}

      <footer className="mt-10 border-t border-slate-200 pt-4 text-xs text-slate-400">
        個人ランキングは表示しません。最小単位はチーム集計、主役はトレンドです。数字は
        答えではなく会話のきっかけとして使ってください。
      </footer>
    </main>
  );
}
