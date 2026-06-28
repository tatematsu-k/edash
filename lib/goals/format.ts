import { formatDuration, formatScore } from '@/lib/format';

/**
 * KPI目標の表示用フォーマッタ（純粋関数）。
 * 単位（ms / count / ratio / index）ごとに既存フォーマッタを使い分ける。
 */
export function formatGoalValue(value: number, unit: string): string {
  switch (unit) {
    case 'ms':
      return formatDuration(value);
    case 'count':
      return `${Math.round(value)}`;
    case 'ratio':
      return formatScore(value);
    case 'index':
      return value.toFixed(2);
    default:
      return `${value}`;
  }
}

/**
 * now が属する四半期の開始（月初 0 時）と終了（翌四半期の開始）を返す。
 * Q1=1-3月, Q2=4-6月, Q3=7-9月, Q4=10-12月。
 */
export function quarterPeriod(now: Date): { periodStart: Date; periodEnd: Date } {
  const year = now.getFullYear();
  const quarterIndex = Math.floor(now.getMonth() / 3); // 0..3
  const startMonth = quarterIndex * 3; // 0,3,6,9
  const periodStart = new Date(year, startMonth, 1, 0, 0, 0, 0);
  const periodEnd = new Date(year, startMonth + 3, 1, 0, 0, 0, 0);
  return { periodStart, periodEnd };
}
