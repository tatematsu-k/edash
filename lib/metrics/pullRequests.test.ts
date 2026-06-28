import { describe, it, expect } from 'vitest';
import type { PullRequest } from '@/db/schema';
import {
  prSizeBucket,
  firstReviewLatencyMs,
  cycleTimeMs,
  throughputByWeek,
  cycleTimeSummary,
  firstReviewLatencySummary,
  prSizeDistribution,
} from './pullRequests';

function makePR(overrides: Partial<PullRequest> = {}): PullRequest {
  return {
    id: 1,
    githubId: 1,
    repoId: 1,
    number: 1,
    authorLogin: 'author',
    title: '',
    state: 'OPEN',
    additions: 0,
    deletions: 0,
    changedFiles: 0,
    reopenedCount: 0,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    firstReviewAt: null,
    mergedAt: null,
    closedAt: null,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

const HOUR = 3600_000;

describe('prSizeBucket', () => {
  it('classifies boundary values into the upper bucket', () => {
    expect(prSizeBucket(199, 0)).toBe('0-200');
    expect(prSizeBucket(200, 0)).toBe('200-400');
    expect(prSizeBucket(399, 0)).toBe('200-400');
    expect(prSizeBucket(400, 0)).toBe('400-600');
    expect(prSizeBucket(599, 0)).toBe('400-600');
    expect(prSizeBucket(600, 0)).toBe('600+');
    expect(prSizeBucket(601, 0)).toBe('600+');
  });

  it('uses additions + deletions', () => {
    expect(prSizeBucket(150, 60)).toBe('200-400'); // 210
  });
});

describe('firstReviewLatencyMs', () => {
  it('returns null when there is no first review', () => {
    expect(firstReviewLatencyMs(makePR({ firstReviewAt: null }))).toBeNull();
  });

  it('returns the ms difference from created to first review', () => {
    const pr = makePR({
      createdAt: new Date('2026-01-01T00:00:00Z'),
      firstReviewAt: new Date('2026-01-01T02:00:00Z'),
    });
    expect(firstReviewLatencyMs(pr)).toBe(2 * HOUR);
  });
});

describe('cycleTimeMs', () => {
  it('returns nulls when neither first review nor merge happened', () => {
    expect(cycleTimeMs(makePR())).toEqual({
      waitingReviewMs: null,
      reviewingMs: null,
      totalMs: null,
    });
  });

  it('returns null reviewing/total when not merged', () => {
    const pr = makePR({
      createdAt: new Date('2026-01-01T00:00:00Z'),
      firstReviewAt: new Date('2026-01-01T01:00:00Z'),
    });
    expect(cycleTimeMs(pr)).toEqual({
      waitingReviewMs: 1 * HOUR,
      reviewingMs: null,
      totalMs: null,
    });
  });

  it('computes all stages for a reviewed and merged PR', () => {
    const pr = makePR({
      createdAt: new Date('2026-01-01T00:00:00Z'),
      firstReviewAt: new Date('2026-01-01T01:00:00Z'),
      mergedAt: new Date('2026-01-01T04:00:00Z'),
    });
    expect(cycleTimeMs(pr)).toEqual({
      waitingReviewMs: 1 * HOUR,
      reviewingMs: 3 * HOUR,
      totalMs: 4 * HOUR,
    });
  });

  it('returns total but null reviewing when merged without a first review', () => {
    const pr = makePR({
      createdAt: new Date('2026-01-01T00:00:00Z'),
      mergedAt: new Date('2026-01-01T05:00:00Z'),
    });
    expect(cycleTimeMs(pr)).toEqual({
      waitingReviewMs: null,
      reviewingMs: null,
      totalMs: 5 * HOUR,
    });
  });
});

describe('throughputByWeek', () => {
  it('groups PRs in the same ISO week together', () => {
    // 2026-01-05 is a Monday; 2026-01-07 (Wed) and 2026-01-11 (Sun) are in the same week.
    const prs = [
      makePR({ createdAt: new Date('2026-01-05T10:00:00Z') }),
      makePR({ createdAt: new Date('2026-01-07T10:00:00Z') }),
      makePR({ createdAt: new Date('2026-01-11T23:00:00Z') }),
    ];
    expect(throughputByWeek(prs)).toEqual([{ week: '2026-01-05', count: 3 }]);
  });

  it('returns weeks in ascending order', () => {
    const prs = [
      makePR({ createdAt: new Date('2026-01-19T10:00:00Z') }), // week of 2026-01-19
      makePR({ createdAt: new Date('2026-01-05T10:00:00Z') }), // week of 2026-01-05
      makePR({ createdAt: new Date('2026-01-12T10:00:00Z') }), // week of 2026-01-12
    ];
    expect(throughputByWeek(prs)).toEqual([
      { week: '2026-01-05', count: 1 },
      { week: '2026-01-12', count: 1 },
      { week: '2026-01-19', count: 1 },
    ]);
  });

  it('maps a Sunday to the preceding Monday', () => {
    // 2026-01-04 is a Sunday -> ISO week Monday is 2025-12-29
    expect(throughputByWeek([makePR({ createdAt: new Date('2026-01-04T12:00:00Z') })])).toEqual([
      { week: '2025-12-29', count: 1 },
    ]);
  });
});

describe('cycleTimeSummary', () => {
  it('only considers merged PRs and reports median + p90 per stage', () => {
    const prs = [
      makePR({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        firstReviewAt: new Date('2026-01-01T01:00:00Z'),
        mergedAt: new Date('2026-01-01T02:00:00Z'),
      }),
      makePR({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        firstReviewAt: new Date('2026-01-01T03:00:00Z'),
        mergedAt: new Date('2026-01-01T06:00:00Z'),
      }),
      // not merged -> excluded
      makePR({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        firstReviewAt: new Date('2026-01-01T05:00:00Z'),
      }),
    ];
    const summary = cycleTimeSummary(prs);
    const waiting = summary.find((s) => s.stage === 'waitingReview')!;
    const total = summary.find((s) => s.stage === 'total')!;
    expect(summary.map((s) => s.stage)).toEqual(['waitingReview', 'reviewing', 'total']);
    expect(waiting.medianMs).toBe(2 * HOUR); // median of [1h, 3h]
    expect(total.medianMs).toBe(4 * HOUR); // median of [2h, 6h]
  });

  it('returns zeros when there are no merged PRs', () => {
    expect(cycleTimeSummary([makePR()])).toEqual([
      { stage: 'waitingReview', medianMs: 0, p90Ms: 0 },
      { stage: 'reviewing', medianMs: 0, p90Ms: 0 },
      { stage: 'total', medianMs: 0, p90Ms: 0 },
    ]);
  });
});

describe('firstReviewLatencySummary', () => {
  it('only considers PRs with a first review', () => {
    const prs = [
      makePR({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        firstReviewAt: new Date('2026-01-01T01:00:00Z'),
      }),
      makePR({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        firstReviewAt: new Date('2026-01-01T03:00:00Z'),
      }),
      makePR(), // no first review -> excluded
    ];
    expect(firstReviewLatencySummary(prs)).toEqual({ medianMs: 2 * HOUR, p90Ms: expect.any(Number) });
  });

  it('returns zeros for an empty / unreviewed set', () => {
    expect(firstReviewLatencySummary([makePR()])).toEqual({ medianMs: 0, p90Ms: 0 });
  });
});

describe('prSizeDistribution', () => {
  it('always returns the 4 fixed buckets, including empty ones as count 0', () => {
    const prs = [makePR({ additions: 10, deletions: 0 }), makePR({ additions: 700, deletions: 0 })];
    const dist = prSizeDistribution(prs);
    expect(dist.map((d) => d.bucket)).toEqual(['0-200', '200-400', '400-600', '600+']);
    expect(dist).toEqual([
      { bucket: '0-200', count: 1 },
      { bucket: '200-400', count: 0 },
      { bucket: '400-600', count: 0 },
      { bucket: '600+', count: 1 },
    ]);
  });

  it('returns all-zero buckets for an empty input', () => {
    const dist = prSizeDistribution([]);
    expect(dist).toHaveLength(4);
    expect(dist.every((d) => d.count === 0)).toBe(true);
  });
});
