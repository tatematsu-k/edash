'use client';

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Panel, StatCard } from './Panel';
import { Guardrail } from '../Guardrail';
import { msToHours, formatDuration } from '@/lib/format';
import type { DashboardData } from '@/lib/dashboard';

const STAGE_LABELS: Record<string, string> = {
  waitingReview: 'レビュー待ち',
  reviewing: 'レビュー中',
  total: '全体(オープン→マージ)',
};

export function CycleTimePanel({
  cycleTime,
  firstReviewLatency,
}: {
  cycleTime: DashboardData['cycleTime'];
  firstReviewLatency: DashboardData['firstReviewLatency'];
}) {
  const chartData = cycleTime.map((s) => ({
    stage: STAGE_LABELS[s.stage] ?? s.stage,
    中央値: msToHours(s.medianMs),
    P90: msToHours(s.p90Ms),
  }));

  return (
    <Panel
      title="フロー（リードタイム）"
      subtitle="マージ済みPRのサイクルタイムをステージ分解（単位: 時間）"
    >
      <div className="mb-4 grid grid-cols-2 gap-3">
        <StatCard
          label="初回レビューまで（中央値）"
          value={formatDuration(firstReviewLatency.medianMs)}
          hint={`P90: ${formatDuration(firstReviewLatency.p90Ms)}`}
        />
        <StatCard
          label="オープン→マージ（中央値）"
          value={formatDuration(
            cycleTime.find((s) => s.stage === 'total')?.medianMs ?? null,
          )}
          hint={`P90: ${formatDuration(
            cycleTime.find((s) => s.stage === 'total')?.p90Ms ?? null,
          )}`}
        />
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 8, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
            <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#64748b' }} />
            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
            <Tooltip formatter={(value) => [`${value} 時間`, '']} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="中央値" fill="#2563eb" radius={[4, 4, 0, 0]} />
            <Bar dataKey="P90" fill="#93c5fd" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Guardrail>
        誰が遅いかではなく「どのステージで滞留するか」を見ます。多くの場合ボトルネックは
        レビュー待ちです。中央値とP90（テール）の両方を見て、一部のPRの長期滞留を見逃さないように。
      </Guardrail>
    </Panel>
  );
}
