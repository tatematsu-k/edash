'use client';

import { useRouter } from 'next/navigation';
import type { DashboardData } from '@/lib/dashboard';

/**
 * 全体 / チーム / リポジトリ の3スコープを1つのselectで切り替える。
 * value: 'all' | 'team:ID' | 'repo:ID'。?team= / ?repo= は後方互換。
 */
export function ScopeFilter({
  repos,
  teams,
  selectedRepoId,
  selectedTeamId,
}: {
  repos: DashboardData['repos'];
  teams: DashboardData['teams'];
  selectedRepoId: number | null;
  selectedTeamId: number | null;
}) {
  const router = useRouter();

  const value =
    selectedTeamId != null
      ? `team:${selectedTeamId}`
      : selectedRepoId != null
        ? `repo:${selectedRepoId}`
        : 'all';

  return (
    <select
      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 shadow-sm"
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        if (v === 'all') router.push('/');
        else if (v.startsWith('team:')) router.push(`/?team=${v.slice(5)}`);
        else if (v.startsWith('repo:')) router.push(`/?repo=${v.slice(5)}`);
      }}
    >
      <option value="all">すべて（全体集計）</option>
      {teams.length > 0 && (
        <optgroup label="チーム">
          {teams.map((t) => (
            <option key={`team-${t.id}`} value={`team:${t.id}`}>
              {t.name}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="リポジトリ">
        {repos.map((r) => (
          <option key={`repo-${r.id}`} value={`repo:${r.id}`}>
            {r.fullName}
          </option>
        ))}
      </optgroup>
    </select>
  );
}
