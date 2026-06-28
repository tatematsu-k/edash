import { redirect } from 'next/navigation';
import Link from 'next/link';
import { db } from '@/db/client';
import { members } from '@/db/schema';
import { getViewer } from '@/lib/auth/guard';
import { MemberRow } from '@/components/members/MemberRow';

export const dynamic = 'force-dynamic';

export default async function MembersPage() {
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

  const rows = await db
    .select({
      id: members.id,
      login: members.login,
      name: members.name,
      email: members.email,
      role: members.role,
    })
    .from(members)
    .orderBy(members.login);

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">メンバー管理</h1>
          <p className="text-sm text-slate-500">
            IDPのemailとGitHub loginの紐付け、roleの設定（個人目標の本人特定に使います）。
          </p>
        </div>
        <Link href="/" className="text-sm text-blue-600 underline">
          ダッシュボードへ
        </Link>
      </header>

      <table className="w-full rounded-lg border border-slate-200 bg-white">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="px-3 py-2">GitHub login</th>
            <th className="px-3 py-2">名前</th>
            <th className="px-3 py-2">IDP email（名寄せ）</th>
            <th className="px-3 py-2">role</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <MemberRow key={m.id} member={m} />
          ))}
        </tbody>
      </table>
    </main>
  );
}
