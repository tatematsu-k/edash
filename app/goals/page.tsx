import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getViewer } from '@/lib/auth/guard';
import { db } from '@/db/client';
import { teams as teamsTable, repositories } from '@/db/schema';
import { listGoalsWithProgress } from '@/lib/goals/repo';
import {
  METRIC_KEYS,
  METRIC_LABELS,
  METRIC_UNITS,
  METRIC_DEFAULT_DIRECTION,
  GAMING_WARNING_KEYS,
} from '@/lib/goals/metrics';
import { GoalCard } from '@/components/goals/GoalCard';
import { GoalForm } from '@/components/goals/GoalForm';

export const dynamic = 'force-dynamic';

const ERROR_MESSAGES: Record<string, string> = {
  'no-member': '個人目標を作るには、あなたのGitHubアカウントがメンバー登録されている必要があります。EMにご相談ください。',
  forbidden: 'この目標を削除する権限がありません。',
  'not-found': '対象の目標が見つかりませんでした。',
};

export default async function GoalsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');

  const isAdmin = viewer.role === 'admin';
  const { error } = await searchParams;

  const items = await listGoalsWithProgress({
    viewerLogin: viewer.login,
    isAdmin,
  });

  const teamGoals = items.filter((i) => i.goal.scope === 'team');
  const personalGoals = items.filter((i) => i.goal.scope === 'personal');

  // フォームの選択肢（読み取りのみ）
  const teams = await db
    .select({ id: teamsTable.id, name: teamsTable.name })
    .from(teamsTable)
    .orderBy(teamsTable.name);
  const repos = await db
    .select({ id: repositories.id, fullName: repositories.fullName })
    .from(repositories)
    .orderBy(repositories.fullName);

  const metrics = METRIC_KEYS.map((key) => ({
    key,
    label: METRIC_LABELS[key],
    unit: METRIC_UNITS[key],
    direction: METRIC_DEFAULT_DIRECTION[key],
    gamingWarning: GAMING_WARNING_KEYS.includes(key),
  }));

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">KPI目標</h1>
          <p className="text-sm text-slate-500">
            前期の実測をベースラインに、四半期ごとの改善を一緒に見るための目標です。
          </p>
        </div>
        <Link href="/" className="text-sm text-blue-600 underline">
          ダッシュボードへ
        </Link>
      </header>

      <p className="mb-6 rounded-lg bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">
        💬 個人ランキングは作りません。トレンドと自己改善のための目標です。数字は評価ではなく、
        プロセスの詰まりを一緒に見つけるための鏡として使ってください。
      </p>

      {error && ERROR_MESSAGES[error] && (
        <p className="mb-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {ERROR_MESSAGES[error]}
        </p>
      )}

      {/* チーム目標 */}
      <section className="mb-10">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">チーム目標</h2>
        {teamGoals.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-400">
            チーム目標はまだありません。
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {teamGoals.map((item) => (
              <GoalCard key={item.goal.id} item={item} canDelete={isAdmin} />
            ))}
          </div>
        )}
      </section>

      {/* 個人目標 */}
      <section className="mb-10">
        <h2 className="mb-1 text-sm font-semibold text-slate-700">個人目標</h2>
        <p className="mb-3 text-xs text-slate-400">本人とEMのみ閲覧できます。</p>
        {personalGoals.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-400">
            個人目標はまだありません。
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {personalGoals.map((item) => (
              <GoalCard key={item.goal.id} item={item} canDelete />
            ))}
          </div>
        )}
      </section>

      {/* 作成フォーム */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-1 text-base font-semibold text-slate-800">新しい目標を作成</h2>
        <p className="mb-4 text-xs text-slate-500">
          {isAdmin
            ? 'チーム目標と個人目標を作成できます。'
            : '個人目標を作成できます（自分とEMのみ閲覧）。'}
        </p>
        <GoalForm isAdmin={isAdmin} teams={teams} repos={repos} metrics={metrics} />
      </section>
    </main>
  );
}
