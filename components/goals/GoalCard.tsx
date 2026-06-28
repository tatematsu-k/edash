'use client';

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts';
import type { GoalWithProgress } from '@/lib/goals/repo';
import {
  GAMING_WARNING_KEYS,
  METRIC_LABELS,
  type MetricKey,
} from '@/lib/goals/metrics';
import { formatGoalValue } from '@/lib/goals/format';
import { formatScore } from '@/lib/format';
import { deleteGoalAction } from '@/app/goals/actions';

const BAR_COLORS = {
  baseline: '#cbd5e1', // slate-300
  current: '#2563eb', // blue-600
};

export function GoalCard({
  item,
  canDelete,
}: {
  item: GoalWithProgress;
  canDelete: boolean;
}) {
  const { goal, metricLabel, current, baseline, achievement, delta, distance } = item;
  const unit = goal.unit;
  const metricKey = goal.metricKey as MetricKey;
  const target = goal.targetValue;

  const isGamingMetric = GAMING_WARNING_KEYS.includes(metricKey);

  // 改善方向の判定（評価ではなく傾向の中立表現）
  // increase 指標は delta.abs>0 が改善、decrease 指標は delta.abs<0 が改善。
  let trendLabel: string | null = null;
  if (delta) {
    const improving =
      goal.direction === 'increase' ? delta.abs > 0 : delta.abs < 0;
    const flat = delta.abs === 0;
    trendLabel = flat ? '前期比 横ばい' : improving ? '前期比 改善' : '前期比 後退';
  }

  // baseline/current/target の簡易バーチャート用データ。
  // 注: 時系列のトレンド表示は将来拡張（履歴スナップショットの保存後）で対応する。
  const chartData = [
    { name: '前期', key: 'baseline', value: baseline ?? 0 },
    { name: '現在', key: 'current', value: current },
  ];

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-800">{metricLabel}</h3>
          <p className="text-xs text-slate-500">
            {goal.direction === 'increase' ? '増やす' : '減らす'}方向 ・ 四半期目標
          </p>
        </div>
        {goal.guardrailMetricKey && (
          <span className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700">
            質ガードレール: {METRIC_LABELS[goal.guardrailMetricKey as MetricKey] ??
              goal.guardrailMetricKey}{' '}
            を併せて確認
          </span>
        )}
      </header>

      {/* 達成率バー */}
      <div className="mb-4">
        {achievement === null ? (
          <p className="text-xs text-slate-400">目標値なし（トレンド観測のための目標）</p>
        ) : (
          <>
            <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
              <span>達成度</span>
              <span className="tabular-nums text-slate-700">{formatScore(achievement)}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-blue-500"
                style={{ width: `${Math.round(achievement * 100)}%` }}
              />
            </div>
          </>
        )}
      </div>

      {/* 3点の値 */}
      <div className="mb-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-slate-50 px-2 py-2">
          <div className="text-[11px] text-slate-500">前期</div>
          <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-700">
            {baseline === null ? '—' : formatGoalValue(baseline, unit)}
          </div>
        </div>
        <div className="rounded-lg bg-blue-50 px-2 py-2">
          <div className="text-[11px] text-slate-500">現在</div>
          <div className="mt-0.5 text-sm font-semibold tabular-nums text-blue-700">
            {formatGoalValue(current, unit)}
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-2 py-2">
          <div className="text-[11px] text-slate-500">目標</div>
          <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-700">
            {target === null ? '—' : formatGoalValue(target, unit)}
          </div>
        </div>
      </div>

      {/* 前期比デルタ・残り距離（中立色） */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        {delta && (
          <span>
            {trendLabel}: {delta.abs >= 0 ? '+' : '−'}
            {formatGoalValue(Math.abs(delta.abs), unit)}（{delta.pct >= 0 ? '+' : '−'}
            {Math.abs(Math.round(delta.pct * 100))}%）
          </span>
        )}
        {distance !== null && (
          <span>
            目標まで残り {formatGoalValue(distance, unit)}
            {distance === 0 && '（到達）'}
          </span>
        )}
      </div>

      {/* baseline → current バーチャート（target は ReferenceLine） */}
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
            <YAxis hide />
            <Tooltip formatter={(value) => [formatGoalValue(Number(value), unit), '値']} />
            {target !== null && (
              <ReferenceLine
                y={target}
                stroke="#94a3b8"
                strokeDasharray="4 4"
                label={{
                  value: `目標 ${formatGoalValue(target, unit)}`,
                  position: 'insideTopRight',
                  fontSize: 10,
                  fill: '#64748b',
                }}
              />
            )}
            <Bar dataKey="value" radius={[4, 4, 0, 0]}>
              {chartData.map((d) => (
                <Cell
                  key={d.key}
                  fill={d.key === 'current' ? BAR_COLORS.current : BAR_COLORS.baseline}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {goal.note && (
        <p className="mt-3 text-xs leading-relaxed text-slate-500">{goal.note}</p>
      )}

      {isGamingMetric && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700">
          ⚠️ PR数は分割で水増しされやすい指標です。件数だけでなく、質（レビューやサイズ）と合わせて見てください。
        </p>
      )}

      {canDelete && (
        <form action={deleteGoalAction.bind(null, goal.id)} className="mt-3">
          <button
            type="submit"
            className="text-xs text-slate-400 underline hover:text-slate-600"
          >
            この目標を削除
          </button>
        </form>
      )}
    </article>
  );
}
