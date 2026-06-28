import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getViewer } from '@/lib/auth/guard';
import { listTeams } from '@/lib/teams';
import { createTeamAction } from './actions';

export const dynamic = 'force-dynamic';

const ERROR_MESSAGES: Record<string, string> = {
  name: 'チーム名を入力してください。',
  slug: 'slug が空、または使用できない文字のみです。',
  duplicate: 'その slug は既に使用されています。別の slug を指定してください。',
};

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');

  if (viewer.role !== 'admin') {
    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          このページは管理者(EM)のみ利用できます。
        </p>
        <Link href="/" className="mt-4 inline-block text-sm text-blue-600 underline">
          ダッシュボードへ戻る
        </Link>
      </main>
    );
  }

  const { error } = await searchParams;
  const teams = await listTeams();

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">チーム管理</h1>
          <p className="text-sm text-slate-500">
            チームの作成と、リポジトリ・メンバーの紐付けを管理します。
          </p>
        </div>
        <Link href="/" className="text-sm text-blue-600 underline">
          ダッシュボードへ
        </Link>
      </header>

      {error && ERROR_MESSAGES[error] && (
        <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {ERROR_MESSAGES[error]}
        </p>
      )}

      <section className="mb-8 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">新規チーム作成</h2>
        <form action={createTeamAction} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-xs text-slate-500">
            チーム名
            <input
              name="name"
              required
              placeholder="Platform Team"
              className="mt-1 w-56 rounded border border-slate-300 px-2 py-1 text-sm text-slate-800"
            />
          </label>
          <label className="flex flex-col text-xs text-slate-500">
            slug（任意・空ならチーム名から生成）
            <input
              name="slug"
              placeholder="platform-team"
              className="mt-1 w-56 rounded border border-slate-300 px-2 py-1 text-sm text-slate-800"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-slate-700 px-3 py-1.5 text-sm text-white hover:bg-slate-600"
          >
            作成
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-slate-700">チーム一覧</h2>
        {teams.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-400">
            チームがまだありません。
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {teams.map((team) => (
              <li key={team.id}>
                <Link
                  href={`/teams/${team.id}`}
                  className="flex items-center justify-between px-4 py-3 hover:bg-slate-50"
                >
                  <span className="text-sm font-medium text-slate-800">{team.name}</span>
                  <span className="font-mono text-xs text-slate-400">{team.slug}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
