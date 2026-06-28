import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { asc } from 'drizzle-orm';
import { db } from '@/db/client';
import { repositories, members } from '@/db/schema';
import { getViewer } from '@/lib/auth/guard';
import { getTeam } from '@/lib/teams';
import { updateTeamAction, deleteTeamAction } from '../actions';
import { RepoPicker } from '@/components/teams/RepoPicker';
import { MemberPicker } from '@/components/teams/MemberPicker';

export const dynamic = 'force-dynamic';

const ERROR_MESSAGES: Record<string, string> = {
  name: 'チーム名を入力してください。',
  slug: 'slug が空、または使用できない文字のみです。',
  duplicate: 'その slug は既に使用されています。別の slug を指定してください。',
};

export default async function TeamDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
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

  const { id } = await params;
  const teamId = Number(id);
  if (!Number.isInteger(teamId)) notFound();

  const data = await getTeam(teamId);
  if (!data) notFound();

  const { team, repoIds, memberIds } = data;
  const { error } = await searchParams;

  const [allRepos, allMembers] = await Promise.all([
    db
      .select({ id: repositories.id, fullName: repositories.fullName })
      .from(repositories)
      .orderBy(asc(repositories.fullName)),
    db
      .select({ id: members.id, login: members.login, name: members.name })
      .from(members)
      .orderBy(asc(members.login)),
  ]);

  const deleteThisTeam = deleteTeamAction.bind(null, teamId);

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{team.name}</h1>
          <p className="font-mono text-xs text-slate-400">{team.slug}</p>
        </div>
        <Link href="/teams" className="text-sm text-blue-600 underline">
          チーム一覧へ
        </Link>
      </header>

      {error && ERROR_MESSAGES[error] && (
        <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {ERROR_MESSAGES[error]}
        </p>
      )}

      <section className="mb-8 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">チーム情報</h2>
        <form action={updateTeamAction} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="teamId" value={team.id} />
          <label className="flex flex-col text-xs text-slate-500">
            チーム名
            <input
              name="name"
              required
              defaultValue={team.name}
              className="mt-1 w-56 rounded border border-slate-300 px-2 py-1 text-sm text-slate-800"
            />
          </label>
          <label className="flex flex-col text-xs text-slate-500">
            slug
            <input
              name="slug"
              defaultValue={team.slug}
              className="mt-1 w-56 rounded border border-slate-300 px-2 py-1 text-sm text-slate-800"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-slate-700 px-3 py-1.5 text-sm text-white hover:bg-slate-600"
          >
            更新
          </button>
        </form>
      </section>

      <div className="mb-8 grid gap-8 md:grid-cols-2">
        <section>
          <h2 className="mb-3 text-sm font-semibold text-slate-700">リポジトリ紐付け</h2>
          <RepoPicker teamId={team.id} repos={allRepos} selectedIds={repoIds} />
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold text-slate-700">メンバー紐付け</h2>
          <MemberPicker teamId={team.id} members={allMembers} selectedIds={memberIds} />
        </section>
      </div>

      <section className="rounded-lg border border-red-200 bg-red-50 p-4">
        <h2 className="mb-2 text-sm font-semibold text-red-700">危険な操作</h2>
        <form action={deleteThisTeam}>
          <button
            type="submit"
            className="rounded bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-500"
          >
            このチームを削除
          </button>
        </form>
      </section>
    </main>
  );
}
