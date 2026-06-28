'use client';

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Panel, StatCard } from './Panel';
import { Guardrail } from '../Guardrail';
import type { DashboardData } from '@/lib/dashboard';

function concentrationLabel(hhi: number, reviewerCount: number): string {
  if (reviewerCount === 0) return 'データなし';
  if (hhi >= 0.5) return '高（特定の人に集中）';
  if (hhi >= 0.3) return 'やや偏り';
  return '分散（健全）';
}

export function CollaborationPanel({
  concentration,
}: {
  concentration: DashboardData['concentration'];
}) {
  const reviewers = concentration.perReviewer;
  const label = concentrationLabel(concentration.hhi, reviewers.length);

  return (
    <Panel title="協働" subtitle="レビュー負荷の分布（バス係数 / 属人化の検知）">
      <div className="mb-4 grid grid-cols-2 gap-3">
        <StatCard
          label="レビュー集中度 (HHI)"
          value={concentration.hhi.toFixed(2)}
          hint={label}
        />
        <StatCard
          label="レビュー担当者数"
          value={`${reviewers.length} 人`}
          hint="レビューに参加している人数"
        />
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            layout="vertical"
            data={reviewers}
            margin={{ top: 8, right: 16, bottom: 8, left: 24 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
            <YAxis
              type="category"
              dataKey="reviewer"
              tick={{ fontSize: 11, fill: '#64748b' }}
              width={70}
            />
            <Tooltip formatter={(value) => [`${value} 件`, 'レビュー数']} />
            <Bar dataKey="count" fill="#8b5cf6" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Guardrail>
        個人を評価・比較するためではなく、レビューが特定の人に集中していないか（属人化・燃え尽き
        リスク）を見るためのものです。偏っていれば「レビューできる人を増やす」きっかけにします。
      </Guardrail>
    </Panel>
  );
}
