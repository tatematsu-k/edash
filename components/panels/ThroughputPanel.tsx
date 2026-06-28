'use client';

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Panel } from './Panel';
import { Guardrail } from '../Guardrail';
import type { DashboardData } from '@/lib/dashboard';

export function ThroughputPanel({ data }: { data: DashboardData['throughput'] }) {
  return (
    <Panel title="スループット" subtitle="PR作成数の週次トレンド">
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
            <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#64748b' }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
            <Tooltip
              labelFormatter={(v) => `週: ${v}`}
              formatter={(value) => [`${value} 件`, 'PR作成数']}
            />
            <Line
              type="monotone"
              dataKey="count"
              stroke="#2563eb"
              strokeWidth={2}
              dot={{ r: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Guardrail>
        PR数はチームの流量の目安です。個人の頑張りの指標ではなく、件数だけでなく
        サイズ分布と合わせて見てください。
      </Guardrail>
    </Panel>
  );
}
