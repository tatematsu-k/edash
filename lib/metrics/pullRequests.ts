import type { PullRequest } from '@/db/schema';
import { median, percentile } from './stats';

/**
 * PR を起点としたフロー / スループット / サイズ系の指標（純粋関数）。
 *
 * サイクルタイムの方針:
 *   ここで扱う「サイクルタイム」は PR オープンを起点とする（オープン→初回レビュー→マージ）。
 *   実装に着手してから PR を開くまでのコーディング前段階は GitHub からは観測できないため対象外。
 *   timestamp 列は postgres-js から JS の Date として返る前提で計算する。
 */

export type PrSizeBucket = '0-200' | '200-400' | '400-600' | '600+';

const SIZE_BUCKETS: readonly PrSizeBucket[] = ['0-200', '200-400', '400-600', '600+'];

/**
 * additions + deletions でサイズバケットを判定する。
 * 境界(200,400,600 ちょうど)は上のバケット側に入れる（例: 200 -> '200-400'）。
 */
export function prSizeBucket(additions: number, deletions: number): PrSizeBucket {
  const total = additions + deletions;
  if (total < 200) return '0-200';
  if (total < 400) return '200-400';
  if (total < 600) return '400-600';
  return '600+';
}

/**
 * PR オープンから初回レビューまでのミリ秒。firstReviewAt が無ければ null。
 */
export function firstReviewLatencyMs(pr: PullRequest): number | null {
  if (!pr.firstReviewAt) return null;
  return pr.firstReviewAt.getTime() - pr.createdAt.getTime();
}

/**
 * サイクルタイムをステージ分解する。
 *  - waitingReviewMs: created -> firstReview
 *  - reviewingMs:     firstReview -> merged
 *  - totalMs:         created -> merged
 * 該当データが無いフィールドは null。
 */
export function cycleTimeMs(pr: PullRequest): {
  waitingReviewMs: number | null;
  reviewingMs: number | null;
  totalMs: number | null;
} {
  const created = pr.createdAt.getTime();
  const firstReview = pr.firstReviewAt ? pr.firstReviewAt.getTime() : null;
  const merged = pr.mergedAt ? pr.mergedAt.getTime() : null;

  return {
    waitingReviewMs: firstReview !== null ? firstReview - created : null,
    reviewingMs: firstReview !== null && merged !== null ? merged - firstReview : null,
    totalMs: merged !== null ? merged - created : null,
  };
}

/**
 * createdAt を ISO 週（月曜始まり, UTC, 'YYYY-MM-DD' 文字列）でグルーピングした PR 数。
 * 週は昇順ソート。
 */
export function throughputByWeek(prs: PullRequest[]): { week: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const pr of prs) {
    const week = isoWeekMonday(pr.createdAt);
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([week, count]) => ({ week, count }))
    .sort((a, b) => a.week.localeCompare(b.week));
}

/**
 * mergedAt がある PR のみを対象に、各ステージの中央値と P90 を返す。
 */
export function cycleTimeSummary(
  prs: PullRequest[],
): { stage: 'waitingReview' | 'reviewing' | 'total'; medianMs: number; p90Ms: number }[] {
  const stages = ['waitingReview', 'reviewing', 'total'] as const;
  const values: Record<(typeof stages)[number], number[]> = {
    waitingReview: [],
    reviewing: [],
    total: [],
  };

  for (const pr of prs) {
    if (!pr.mergedAt) continue;
    const ct = cycleTimeMs(pr);
    if (ct.waitingReviewMs !== null) values.waitingReview.push(ct.waitingReviewMs);
    if (ct.reviewingMs !== null) values.reviewing.push(ct.reviewingMs);
    if (ct.totalMs !== null) values.total.push(ct.totalMs);
  }

  return stages.map((stage) => ({
    stage,
    medianMs: median(values[stage]),
    p90Ms: percentile(values[stage], 90),
  }));
}

/**
 * firstReviewAt がある PR のみを対象に、初回レビュー応答時間の中央値と P90 を返す。
 */
export function firstReviewLatencySummary(prs: PullRequest[]): { medianMs: number; p90Ms: number } {
  const latencies: number[] = [];
  for (const pr of prs) {
    const latency = firstReviewLatencyMs(pr);
    if (latency !== null) latencies.push(latency);
  }
  return { medianMs: median(latencies), p90Ms: percentile(latencies, 90) };
}

/**
 * PR サイズ分布。4バケット固定順序で件数を返す。0件のバケットも count:0 で含める。
 */
export function prSizeDistribution(prs: PullRequest[]): { bucket: string; count: number }[] {
  const counts: Record<PrSizeBucket, number> = {
    '0-200': 0,
    '200-400': 0,
    '400-600': 0,
    '600+': 0,
  };
  for (const pr of prs) {
    counts[prSizeBucket(pr.additions, pr.deletions)] += 1;
  }
  return SIZE_BUCKETS.map((bucket) => ({ bucket, count: counts[bucket] }));
}

/**
 * 与えられた日付が属する ISO 週の月曜日を UTC で求め、'YYYY-MM-DD' 文字列で返す。
 */
function isoWeekMonday(d: Date): string {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = date.getUTCDay(); // 0=Sun .. 6=Sat
  const shiftToMonday = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + shiftToMonday);
  return date.toISOString().slice(0, 10);
}
