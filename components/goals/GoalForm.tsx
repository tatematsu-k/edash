'use client';

import { useState } from 'react';
import { useFormStatus } from 'react-dom';
import { createGoalAction } from '@/app/goals/actions';

type MetricOption = {
  key: string;
  label: string;
  unit: string;
  direction: 'increase' | 'decrease';
  gamingWarning: boolean;
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded bg-slate-700 px-4 py-1.5 text-sm text-white hover:bg-slate-600 disabled:opacity-50"
    >
      {pending ? '作成中…' : '目標を作成'}
    </button>
  );
}

export function GoalForm({
  isAdmin,
  teams,
  repos,
  metrics,
}: {
  isAdmin: boolean;
  teams: { id: number; name: string }[];
  repos: { id: number; fullName: string }[];
  metrics: MetricOption[];
}) {
  const [scope, setScope] = useState<'team' | 'personal'>('personal');
  const [metricKey, setMetricKey] = useState<string>(metrics[0]?.key ?? '');

  const selectedMetric = metrics.find((m) => m.key === metricKey);

  const inputClass =
    'mt-1 rounded border border-slate-300 px-2 py-1 text-sm text-slate-800';

  return (
    <form action={createGoalAction} className="space-y-4">
      {/* スコープ */}
      <div>
        <span className="text-xs font-medium text-slate-500">対象</span>
        {isAdmin ? (
          <div className="mt-1 flex gap-4 text-sm text-slate-700">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="scope"
                value="personal"
                checked={scope === 'personal'}
                onChange={() => setScope('personal')}
              />
              個人目標（自分のみ・非公開）
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="scope"
                value="team"
                checked={scope === 'team'}
                onChange={() => setScope('team')}
              />
              チーム目標（共有）
            </label>
          </div>
        ) : (
          <>
            <input type="hidden" name="scope" value="personal" />
            <p className="mt-1 text-sm text-slate-600">
              個人目標（自分とEMのみ閲覧できます）
            </p>
          </>
        )}
      </div>

      {/* 指標 */}
      <label className="flex flex-col text-xs text-slate-500">
        指標
        <select
          name="metricKey"
          value={metricKey}
          onChange={(e) => setMetricKey(e.target.value)}
          className={inputClass}
        >
          {metrics.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
      </label>

      {selectedMetric?.gamingWarning && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700">
          ⚠️ この指標は数値合わせ（ゲーミング）を誘発しやすい指標です。質と合わせて運用してください。
        </p>
      )}

      {/* 方向 */}
      <label className="flex flex-col text-xs text-slate-500">
        方向
        <select
          name="direction"
          defaultValue={selectedMetric?.direction ?? 'increase'}
          key={metricKey /* 指標変更で既定方向を更新 */}
          className={inputClass}
        >
          <option value="increase">増やす</option>
          <option value="decrease">減らす</option>
        </select>
      </label>

      {/* 目標値（任意） */}
      <label className="flex flex-col text-xs text-slate-500">
        目標値（任意・未入力ならトレンド観測のみ）
        <input
          name="targetValue"
          type="number"
          step="any"
          placeholder={`単位: ${selectedMetric?.unit ?? ''}`}
          className={inputClass}
        />
      </label>

      {/* チーム目標時のみ: team / repo */}
      {scope === 'team' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col text-xs text-slate-500">
            チーム（任意）
            <select name="teamId" defaultValue="" className={inputClass}>
              <option value="">指定なし（全リポジトリ）</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-xs text-slate-500">
            リポジトリ（任意）
            <select name="repoId" defaultValue="" className={inputClass}>
              <option value="">指定なし</option>
              {repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {/* 質ガードレール（任意） */}
      <label className="flex flex-col text-xs text-slate-500">
        質ガードレール指標（任意・併せて確認する指標）
        <select name="guardrailMetricKey" defaultValue="" className={inputClass}>
          <option value="">なし</option>
          {metrics
            .filter((m) => m.key !== metricKey)
            .map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
        </select>
      </label>

      {/* メモ */}
      <label className="flex flex-col text-xs text-slate-500">
        メモ（任意）
        <textarea
          name="note"
          rows={2}
          placeholder="この目標の背景や、見るときの注意点など"
          className={inputClass}
        />
      </label>

      <SubmitButton />
    </form>
  );
}
