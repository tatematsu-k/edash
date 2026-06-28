import { describe, it, expect } from 'vitest';
import type { PullRequest, Review, ReviewComment } from '@/db/schema';
import { filterByPeriod, computeBaseline } from './baseline';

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

describe('filterByPeriod', () => {
  const start = new Date('2026-01-01T00:00:00Z');
  const end = new Date('2026-02-01T00:00:00Z');

  it('[start, end) の半開区間で絞り込む（start は含む / end は含まない）', () => {
    const records = [
      makePr({ id: 1, createdAt: new Date('2025-12-31T23:59:59Z') }), // before -> 除外
      makePr({ id: 2, createdAt: start }), // start ちょうど -> 含む
      makePr({ id: 3, createdAt: new Date('2026-01-15T00:00:00Z') }), // in
      makePr({ id: 4, createdAt: end }), // end ちょうど -> 除外
      makePr({ id: 5, createdAt: new Date('2026-02-02T00:00:00Z') }), // after -> 除外
    ];
    const filtered = filterByPeriod(records, start, end);
    expect(filtered.map((r) => r.id)).toEqual([2, 3]);
  });

  it('該当なしなら空配列', () => {
    const records = [makePr({ createdAt: new Date('2025-01-01T00:00:00Z') })];
    expect(filterByPeriod(records, start, end)).toEqual([]);
  });
});

describe('computeBaseline', () => {
  const period = {
    start: new Date('2026-01-01T00:00:00Z'),
    end: new Date('2026-02-01T00:00:00Z'),
  };

  it('期間内の PR 数だけを数える（prCount）', () => {
    const prs = [
      makePr({ id: 1, createdAt: new Date('2026-01-10T00:00:00Z') }),
      makePr({ id: 2, createdAt: new Date('2026-01-20T00:00:00Z') }),
      makePr({ id: 3, createdAt: new Date('2026-03-01T00:00:00Z') }), // 期間外
    ];
    const val = computeBaseline('prCount', { prs, reviews: [], comments: [] }, period);
    expect(val).toBe(2);
  });

  it('reviewerHhi は期間内 PR に属する review のみで算出する', () => {
    // 期間内 PR: id=1。期間外 PR: id=2。
    const prs = [
      makePr({ id: 1, createdAt: new Date('2026-01-10T00:00:00Z') }),
      makePr({ id: 2, createdAt: new Date('2026-03-01T00:00:00Z') }),
    ];
    // PR1 のレビュー: bob x2 -> HHI = 1（1人集中）
    // PR2 のレビュー（期間外なので無視されるべき）: carol x10
    const reviews = [
      makeReview({ id: 1, prId: 1, reviewerLogin: 'bob' }),
      makeReview({ id: 2, prId: 1, reviewerLogin: 'bob' }),
      ...Array.from({ length: 10 }, (_, i) =>
        makeReview({ id: 100 + i, prId: 2, reviewerLogin: 'carol' }),
      ),
    ];
    const val = computeBaseline('reviewerHhi', { prs, reviews, comments: [] }, period);
    expect(val).toBe(1);
  });

  it('期間内 PR が無ければ 0 系（reviews があっても除外される）', () => {
    const prs = [makePr({ id: 1, createdAt: new Date('2026-03-01T00:00:00Z') })];
    const reviews = [makeReview({ id: 1, prId: 1, reviewerLogin: 'bob' })];
    const val = computeBaseline('reviewerHhi', { prs, reviews, comments: [] }, period);
    expect(val).toBe(0);
  });

  it('firstReviewLatencyMedianMs は期間内 PR のみ対象', () => {
    const HOUR = 60 * 60 * 1000;
    const prs = [
      makePr({
        id: 1,
        createdAt: new Date('2026-01-05T00:00:00Z'),
        firstReviewAt: new Date('2026-01-05T03:00:00Z'),
      }),
      // 期間外。値が混ざると中央値が変わるはず（無視される）。
      makePr({
        id: 2,
        createdAt: new Date('2026-03-05T00:00:00Z'),
        firstReviewAt: new Date('2026-03-05T20:00:00Z'),
      }),
    ];
    const val = computeBaseline('firstReviewLatencyMedianMs', { prs, reviews: [], comments: [] }, period);
    expect(val).toBe(3 * HOUR);
  });
});
