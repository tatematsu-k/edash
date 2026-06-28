import { describe, it, expect } from 'vitest';
import type { PullRequest, Review, ReviewComment } from '@/db/schema';
import {
  METRIC_KEYS,
  METRIC_LABELS,
  METRIC_UNITS,
  METRIC_DEFAULT_DIRECTION,
  GAMING_WARNING_KEYS,
  computeMetricValue,
  achievementRatio,
  periodOverPeriodDelta,
  distanceToTarget,
  type MetricKey,
} from './metrics';

// --- テスト用ファクトリ（純粋関数の入力に必要なフィールドのみ埋める） ---

function makePr(overrides: Partial<PullRequest> = {}): PullRequest {
  const base = {
    id: 1,
    githubId: 1,
    repoId: 1,
    number: 1,
    authorLogin: 'alice',
    title: '',
    state: 'MERGED',
    additions: 0,
    deletions: 0,
    changedFiles: 0,
    reopenedCount: 0,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    firstReviewAt: null,
    mergedAt: null,
    closedAt: null,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
  return { ...base, ...overrides } as PullRequest;
}

function makeReview(overrides: Partial<Review> = {}): Review {
  const base = {
    id: 1,
    githubId: 1,
    prId: 1,
    reviewerLogin: 'bob',
    state: 'APPROVED',
    submittedAt: new Date('2026-01-01T00:00:00Z'),
  };
  return { ...base, ...overrides } as Review;
}

const HOUR = 60 * 60 * 1000;

describe('METRIC metadata', () => {
  it('全 MetricKey にラベル・単位・方向が定義されている', () => {
    for (const key of METRIC_KEYS) {
      expect(typeof METRIC_LABELS[key]).toBe('string');
      expect(METRIC_LABELS[key].length).toBeGreaterThan(0);
      expect(['ms', 'count', 'ratio', 'index']).toContain(METRIC_UNITS[key]);
      expect(['increase', 'decrease']).toContain(METRIC_DEFAULT_DIRECTION[key]);
    }
  });

  it('単位の割り当てが仕様どおり', () => {
    expect(METRIC_UNITS.firstReviewLatencyMedianMs).toBe('ms');
    expect(METRIC_UNITS.cycleTimeTotalMedianMs).toBe('ms');
    expect(METRIC_UNITS.prSizeMedian).toBe('count');
    expect(METRIC_UNITS.prCount).toBe('count');
    expect(METRIC_UNITS.reviewerHhi).toBe('index');
  });

  it('デフォルト方向が仕様どおり', () => {
    expect(METRIC_DEFAULT_DIRECTION.firstReviewLatencyMedianMs).toBe('decrease');
    expect(METRIC_DEFAULT_DIRECTION.cycleTimeTotalMedianMs).toBe('decrease');
    expect(METRIC_DEFAULT_DIRECTION.prSizeMedian).toBe('decrease');
    expect(METRIC_DEFAULT_DIRECTION.reviewerHhi).toBe('decrease');
    expect(METRIC_DEFAULT_DIRECTION.prCount).toBe('increase');
  });

  it('GAMING_WARNING_KEYS は prCount のみ（レビュー有用性は含めない）', () => {
    expect(GAMING_WARNING_KEYS).toEqual(['prCount']);
  });
});

describe('computeMetricValue', () => {
  const emptyData = { prs: [] as PullRequest[], reviews: [] as Review[], comments: [] as ReviewComment[] };

  it('firstReviewLatencyMedianMs', () => {
    const prs = [
      makePr({ createdAt: new Date('2026-01-01T00:00:00Z'), firstReviewAt: new Date('2026-01-01T02:00:00Z') }),
      makePr({ createdAt: new Date('2026-01-01T00:00:00Z'), firstReviewAt: new Date('2026-01-01T04:00:00Z') }),
      makePr({ createdAt: new Date('2026-01-01T00:00:00Z'), firstReviewAt: new Date('2026-01-01T06:00:00Z') }),
    ];
    const val = computeMetricValue('firstReviewLatencyMedianMs', { ...emptyData, prs });
    expect(val).toBe(4 * HOUR);
  });

  it('cycleTimeTotalMedianMs は stage==="total" の medianMs', () => {
    const prs = [
      makePr({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        firstReviewAt: new Date('2026-01-01T01:00:00Z'),
        mergedAt: new Date('2026-01-01T10:00:00Z'),
      }),
    ];
    const val = computeMetricValue('cycleTimeTotalMedianMs', { ...emptyData, prs });
    expect(val).toBe(10 * HOUR);
  });

  it('prSizeMedian は additions+deletions の中央値', () => {
    const prs = [
      makePr({ additions: 10, deletions: 0 }), // 10
      makePr({ additions: 20, deletions: 10 }), // 30
      makePr({ additions: 100, deletions: 0 }), // 100
    ];
    const val = computeMetricValue('prSizeMedian', { ...emptyData, prs });
    expect(val).toBe(30);
  });

  it('reviewerHhi', () => {
    // bob 3件, carol 1件 -> (3/4)^2 + (1/4)^2 = 0.625
    const reviews = [
      makeReview({ reviewerLogin: 'bob' }),
      makeReview({ reviewerLogin: 'bob' }),
      makeReview({ reviewerLogin: 'bob' }),
      makeReview({ reviewerLogin: 'carol' }),
    ];
    const val = computeMetricValue('reviewerHhi', { ...emptyData, reviews });
    expect(val).toBeCloseTo(0.625, 10);
  });

  it('prCount', () => {
    const prs = [makePr(), makePr(), makePr()];
    expect(computeMetricValue('prCount', { ...emptyData, prs })).toBe(3);
  });

  it('空配列はすべて 0 系', () => {
    const keys: MetricKey[] = [...METRIC_KEYS];
    for (const key of keys) {
      expect(computeMetricValue(key, emptyData)).toBe(0);
    }
  });
});

describe('achievementRatio', () => {
  it('target が null なら null', () => {
    expect(achievementRatio({ baseline: 100, current: 80, target: null, direction: 'decrease' })).toBeNull();
  });

  it('decrease: 達成途中は 0..1', () => {
    // baseline100 -> target50, current75 => (100-75)/(100-50)=0.5
    expect(achievementRatio({ baseline: 100, current: 75, target: 50, direction: 'decrease' })).toBe(0.5);
  });

  it('decrease: 達成超過は 1 にクランプ', () => {
    // current40 < target50 => (100-40)/(100-50)=1.2 -> 1
    expect(achievementRatio({ baseline: 100, current: 40, target: 50, direction: 'decrease' })).toBe(1);
  });

  it('decrease: 悪化（逆方向）は 0 にクランプ', () => {
    // current120 > baseline => (100-120)/50 = -0.4 -> 0
    expect(achievementRatio({ baseline: 100, current: 120, target: 50, direction: 'decrease' })).toBe(0);
  });

  it('increase: 達成途中は 0..1', () => {
    // baseline10 -> target20, current15 => (15-10)/(20-10)=0.5
    expect(achievementRatio({ baseline: 10, current: 15, target: 20, direction: 'increase' })).toBe(0.5);
  });

  it('increase: 達成超過は 1 にクランプ', () => {
    expect(achievementRatio({ baseline: 10, current: 30, target: 20, direction: 'increase' })).toBe(1);
  });

  it('分母0（baseline===target）: 達成側なら1', () => {
    // decrease: current <= target は達成
    expect(achievementRatio({ baseline: 50, current: 50, target: 50, direction: 'decrease' })).toBe(1);
    expect(achievementRatio({ baseline: 50, current: 40, target: 50, direction: 'decrease' })).toBe(1);
    // increase: current >= target は達成
    expect(achievementRatio({ baseline: 50, current: 60, target: 50, direction: 'increase' })).toBe(1);
  });

  it('分母0（baseline===target）: 未達なら0', () => {
    expect(achievementRatio({ baseline: 50, current: 60, target: 50, direction: 'decrease' })).toBe(0);
    expect(achievementRatio({ baseline: 50, current: 40, target: 50, direction: 'increase' })).toBe(0);
  });

  it('baseline === current は 0（まだ進捗なし）', () => {
    expect(achievementRatio({ baseline: 100, current: 100, target: 50, direction: 'decrease' })).toBe(0);
    expect(achievementRatio({ baseline: 10, current: 10, target: 20, direction: 'increase' })).toBe(0);
  });
});

describe('periodOverPeriodDelta', () => {
  it('改善（増加）', () => {
    expect(periodOverPeriodDelta(100, 150)).toEqual({ abs: 50, pct: 0.5 });
  });

  it('悪化（減少）', () => {
    expect(periodOverPeriodDelta(100, 80)).toEqual({ abs: -20, pct: -0.2 });
  });

  it('baseline=0 のとき pct は 0', () => {
    expect(periodOverPeriodDelta(0, 30)).toEqual({ abs: 30, pct: 0 });
  });
});

describe('distanceToTarget', () => {
  it('target が null なら null', () => {
    expect(distanceToTarget(80, null, 'decrease')).toBeNull();
  });

  it('decrease: 残り距離', () => {
    expect(distanceToTarget(80, 50, 'decrease')).toBe(30);
  });

  it('decrease: 既に超過なら 0', () => {
    expect(distanceToTarget(40, 50, 'decrease')).toBe(0);
  });

  it('increase: 残り距離', () => {
    expect(distanceToTarget(15, 20, 'increase')).toBe(5);
  });

  it('increase: 既に超過なら 0', () => {
    expect(distanceToTarget(25, 20, 'increase')).toBe(0);
  });
});
