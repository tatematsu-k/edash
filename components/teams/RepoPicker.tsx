'use client';

import { useState, useTransition } from 'react';
import { setTeamRepositoriesAction } from '@/app/teams/actions';

export function RepoPicker({
  teamId,
  repos,
  selectedIds,
}: {
  teamId: number;
  repos: { id: number; fullName: string }[];
  selectedIds: number[];
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set(selectedIds));
  const [isPending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);

  function toggle(id: number) {
    setSaved(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save() {
    startTransition(async () => {
      await setTeamRepositoriesAction(teamId, Array.from(selected));
      setSaved(true);
    });
  }

  return (
    <div>
      <ul className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white">
        {repos.length === 0 ? (
          <li className="px-3 py-2 text-sm text-slate-400">リポジトリがありません</li>
        ) : (
          repos.map((repo) => (
            <li key={repo.id} className="border-b border-slate-100 last:border-b-0">
              <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={selected.has(repo.id)}
                  onChange={() => toggle(repo.id)}
                />
                {repo.fullName}
              </label>
            </li>
          ))
        )}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <button
          onClick={save}
          disabled={isPending}
          className="rounded bg-slate-700 px-3 py-1.5 text-sm text-white hover:bg-slate-600 disabled:opacity-50"
        >
          {isPending ? '保存中…' : 'リポジトリを保存'}
        </button>
        {saved && !isPending && <span className="text-xs text-green-600">保存しました</span>}
      </div>
    </div>
  );
}
