import type { PullRequest, Review, ReviewComment } from '@/db/schema';
import {
  median,
  firstReviewLatencySummary,
  cycleTimeSummary,
  reviewerConcentration,
} from '../metrics';

/**
 * KPI 目標で扱う指標の定義・メタデータと、進捗算出の純粋関数群。
 *
 * 思想（プロダクト憲法）: 指標は個人を責めるためではなく、状態を観るための鏡。
 * 現在値・ベースラインは既存の指標関数（@/lib/metrics）を再利用して算出し、
 * ここでは「目標に対する進捗（達成率・距離・前期比）」を導出する。
 */

export const METRIC_KEYS = [
  'firstReviewLatencyMedianMs',
  'cycleTimeTotalMedianMs',
  'prSizeMedian',
  'reviewerHhi',
  'prCount',
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

export const METRIC_LABELS: Record<MetricKey, string> = {
  firstReviewLatencyMedianMs: '初回レビュー時間(中央値)',
  cycleTimeTotalMedianMs: 'サイクルタイム(中央値)',
  prSizeMedian: 'PRサイズ(中央値)',
  reviewerHhi: 'レビュアー集中度(HHI)',
  prCount: 'PR作成数',
};

export const METRIC_UNITS: Record<MetricKey, 'ms' | 'count' | 'ratio' | 'index'> = {
  firstReviewLatencyMedianMs: 'ms',
  cycleTimeTotalMedianMs: 'ms',
  prSizeMedian: 'count',
  reviewerHhi: 'index',
  prCount: 'count',
};

export const METRIC_DEFAULT_DIRECTION: Record<MetricKey, 'increase' | 'decrease'> = {
  firstReviewLatencyMedianMs: 'decrease',
  cycleTimeTotalMedianMs: 'decrease',
  prSizeMedian: 'decrease',
  reviewerHhi: 'decrease',
  prCount: 'increase',
};

/**
 * 目標化するとゲーミング（数値合わせ）を誘発しやすく、UIで警告注記を出す対象。
 * レビュー有用性は目標化対象外（指標として提供しない）のためここには含めない。
 */
export const GAMING_WARNING_KEYS: MetricKey[] = ['prCount'];

/**
 * 指定された指標の値を、与えられた生データから算出する。
 * すべて既存の指標関数を再利用する純粋関数。
 */
export function computeMetricValue(
  metricKey: MetricKey,
  data: { prs: PullRequest[]; reviews: Review[]; comments: ReviewComment[] },
): number {
  switch (metricKey) {
    case 'firstReviewLatencyMedianMs':
      return firstReviewLatencySummary(data.prs).medianMs;
    case 'cycleTimeTotalMedianMs': {
      const total = cycleTimeSummary(data.prs).find((s) => s.stage === 'total');
      return total ? total.medianMs : 0;
    }
    case 'prSizeMedian':
      return median(data.prs.map((p) => p.additions + p.deletions));
    case 'reviewerHhi':
      return reviewerConcentration(data.reviews).hhi;
    case 'prCount':
      return data.prs.length;
  }
}

/**
 * 目標に対する達成率（0..1）。target が null なら null。
 *  - decrease: (baseline - current) / (baseline - target)
 *  - increase: (current - baseline) / (target - baseline)
 * 分母が 0（baseline===target）なら、current が目標達成側にあれば 1、未達なら 0。
 * 結果は 0..1 にクランプする。
 */
export function achievementRatio(opts: {
  baseline: number;
  current: number;
  target: number | null;
  direction: 'increase' | 'decrease';
}): number | null {
  const { baseline, current, target, direction } = opts;
  if (target === null) return null;

  let ratio: number;
  if (direction === 'decrease') {
    const denom = baseline - target;
    if (denom === 0) return current <= target ? 1 : 0;
    ratio = (baseline - current) / denom;
  } else {
    const denom = target - baseline;
    if (denom === 0) return current >= target ? 1 : 0;
    ratio = (current - baseline) / denom;
  }
  return Math.min(1, Math.max(0, ratio));
}

/**
 * 前期（baseline）から現在（current）への変化量。
 *  - abs: current - baseline
 *  - pct: baseline が 0 でなければ (current - baseline) / baseline、0 なら 0。
 */
export function periodOverPeriodDelta(
  baseline: number,
  current: number,
): { abs: number; pct: number } {
  const abs = current - baseline;
  const pct = baseline !== 0 ? (current - baseline) / baseline : 0;
  return { abs, pct };
}

/**
 * 目標までの残り距離（達成済みなら 0）。target が null なら null。
 *  - decrease: max(0, current - target)
 *  - increase: max(0, target - current)
 */
export function distanceToTarget(
  current: number,
  target: number | null,
  direction: 'increase' | 'decrease',
): number | null {
  if (target === null) return null;
  if (direction === 'decrease') return Math.max(0, current - target);
  return Math.max(0, target - current);
}
