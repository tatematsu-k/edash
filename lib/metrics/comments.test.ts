import { describe, it, expect } from 'vitest';
import type { ReviewComment } from '@/db/schema';
import {
  isBoilerplateComment,
  reviewUsefulnessScore,
  reviewUsefulnessByReviewer,
} from './comments';

function makeComment(overrides: Partial<ReviewComment> = {}): ReviewComment {
  return {
    id: 1,
    githubId: 1,
    prId: 1,
    authorLogin: 'reviewer',
    body: 'This change could introduce a race condition when accessed concurrently.',
    length: 0,
    hasInlineRef: false,
    isResolved: false,
    reactionsCount: 0,
    triggeredChange: false,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

describe('isBoilerplateComment', () => {
  it('treats LGTM (any case / spacing) as boilerplate', () => {
    expect(isBoilerplateComment('LGTM')).toBe(true);
    expect(isBoilerplateComment('lgtm ')).toBe(true);
    expect(isBoilerplateComment('  LgTm! ')).toBe(true);
  });

  it('treats +1 as boilerplate', () => {
    expect(isBoilerplateComment('+1')).toBe(true);
  });

  it('treats nice as boilerplate', () => {
    expect(isBoilerplateComment('nice')).toBe(true);
  });

  it('treats emoji-only comments as boilerplate', () => {
    expect(isBoilerplateComment('👍')).toBe(true);
    expect(isBoilerplateComment(' 👍 ')).toBe(true);
  });

  it('treats empty / whitespace as boilerplate', () => {
    expect(isBoilerplateComment('')).toBe(true);
    expect(isBoilerplateComment('   ')).toBe(true);
  });

  it('treats a substantive long comment as NOT boilerplate', () => {
    expect(
      isBoilerplateComment('Could you extract this into a helper so it can be unit tested?'),
    ).toBe(false);
  });
});

describe('reviewUsefulnessScore', () => {
  it('returns 0 for boilerplate', () => {
    expect(reviewUsefulnessScore(makeComment({ body: 'LGTM', triggeredChange: true }))).toBe(0);
  });

  it('gives a high score to a comment that triggered a change and was resolved', () => {
    const score = reviewUsefulnessScore(
      makeComment({
        triggeredChange: true,
        isResolved: true,
        hasInlineRef: true,
        reactionsCount: 5,
      }),
    );
    expect(score).toBeGreaterThan(0.9);
    expect(score).toBeLessThanOrEqual(1);
  });

  it('gives a low score to a substantive comment with no useful attributes', () => {
    const score = reviewUsefulnessScore(makeComment());
    expect(score).toBe(0);
  });

  it('always stays within 0..1', () => {
    const score = reviewUsefulnessScore(
      makeComment({
        triggeredChange: true,
        isResolved: true,
        hasInlineRef: true,
        reactionsCount: 999,
      }),
    );
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(1);
  });

  it('clips reactions at the cap', () => {
    const capped = reviewUsefulnessScore(makeComment({ reactionsCount: 3 }));
    const overCap = reviewUsefulnessScore(makeComment({ reactionsCount: 100 }));
    expect(overCap).toBe(capped);
  });
});

describe('reviewUsefulnessByReviewer', () => {
  it('excludes boilerplate and aggregates by reviewer, sorted by usefulCount desc', () => {
    const comments: ReviewComment[] = [
      makeComment({ authorLogin: 'alice', triggeredChange: true }), // useful
      makeComment({ authorLogin: 'alice', isResolved: true }), // useful
      makeComment({ authorLogin: 'alice', body: 'LGTM' }), // boilerplate, excluded
      makeComment({ authorLogin: 'bob', triggeredChange: true }), // useful
      makeComment({ authorLogin: 'bob', body: 'nice' }), // boilerplate, excluded
    ];
    const result = reviewUsefulnessByReviewer(comments);
    expect(result.map((r) => r.reviewer)).toEqual(['alice', 'bob']);
    expect(result[0]).toMatchObject({ reviewer: 'alice', usefulCount: 2 });
    expect(result[1]).toMatchObject({ reviewer: 'bob', usefulCount: 1 });
    expect(result[0].avgScore).toBeGreaterThan(0);
  });

  it('returns an empty array when all comments are boilerplate', () => {
    expect(reviewUsefulnessByReviewer([makeComment({ body: 'LGTM' })])).toEqual([]);
  });
});
