'use client';

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { Panel, StatCard } from './Panel';
import { Guardrail } from '../Guardrail';
import { formatScore } from '@/lib/format';
import type { DashboardData } from '@/lib/dashboard';

// 600+ を注意色にして「小さく保つ」意図を伝える
const SIZE_COLORS: Record<string, string> = {
  '0-200': '#22c55e',
  '200-400': '#84cc16',
  '400-600': '#f59e0b',
  '600+': '#ef4444',
};

export function QualityPanel({
  sizeDistribution,
  usefulness,
}: {
  sizeDistribution: DashboardData['sizeDistribution'];
  usefulness: DashboardData['usefulness'];
}) {
  return (
    <Panel title="質" subtitle="PRサイズ分布とレビュー有用性（チーム集計）">
      <div className="mb-4 grid grid-cols-2 gap-3">
        <StatCard
          label="レビュー有用性（チーム平均）"
          value={formatScore(usefulness.teamAvgScore)}
          hint="定型句を除いたコメントの平均スコア"
        />
        <StatCard
          label="実質コメント比率"
          value={formatScore(usefulness.substantiveRatio)}
          hint={`実質 ${usefulness.substantiveCount} / 定型句 ${usefulness.boilerplateCount}`}
        />
      </div>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={sizeDistribution}
            margin={{ top: 8, right: 16, bottom: 8, left: -16 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
            <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#64748b' }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
            <Tooltip formatter={(value) => [`${value} 件`, 'PR数']} />
            <Bar dataKey="count" radius={[4, 4, 0, 0]}>
              {sizeDistribution.map((d) => (
                <Cell key={d.bucket} fill={SIZE_COLORS[d.bucket] ?? '#94a3b8'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Guardrail>
        行数は「成果量」ではなく「レビューしやすさ」の指標です。小さなPRほどレビュー品質が
        保ちやすくなります。有用性スコアは個人比較ではなく、レビュー文化の健全性の目安です。
      </Guardrail>
    </Panel>
  );
}
