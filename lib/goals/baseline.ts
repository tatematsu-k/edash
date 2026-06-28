import type { PullRequest, Review, ReviewComment } from '@/db/schema';
import { computeMetricValue, type MetricKey } from './metrics';

/**
 * ベースライン（目標設定時点の現在値）算出のための純粋関数。
 * 期間で生データを絞り込み、既存の指標関数経由で値を導出する。
 */

/**
 * createdAt が半開区間 [start, end) に入るレコードだけを返す。
 * 入力配列は破壊しない。
 */
export function filterByPeriod<T extends { createdAt: Date }>(
  records: T[],
  start: Date,
  end: Date,
): T[] {
  const startMs = start.getTime();
  const endMs = end.getTime();
  return records.filter((r) => {
    const t = r.createdAt.getTime();
    return t >= startMs && t < endMs;
  });
}

/**
 * 指定期間における指標のベースライン値を算出する。
 *  1. prs を [start, end) で絞り込む。
 *  2. reviews / comments は、絞り込んだ prs の id に属するものだけに限定する。
 *  3. computeMetricValue で値を算出する。
 */
export function computeBaseline(
  metricKey: MetricKey,
  data: { prs: PullRequest[]; reviews: Review[]; comments: ReviewComment[] },
  period: { start: Date; end: Date },
): number {
  const prs = filterByPeriod(data.prs, period.start, period.end);
  const prIds = new Set(prs.map((p) => p.id));
  const reviews = data.reviews.filter((r) => prIds.has(r.prId));
  const comments = data.comments.filter((c) => prIds.has(c.prId));
  return computeMetricValue(metricKey, { prs, reviews, comments });
}
