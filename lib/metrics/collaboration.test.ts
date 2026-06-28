import { describe, it, expect } from 'vitest';
import type { Review } from '@/db/schema';
import { reviewerConcentration } from './collaboration';

function makeReview(reviewerLogin: string): Review {
  return {
    id: 1,
    githubId: 1,
    prId: 1,
    reviewerLogin,
    state: 'APPROVED',
    submittedAt: new Date('2026-01-01T00:00:00Z'),
  };
}

describe('reviewerConcentration', () => {
  it('returns safe values for an empty array', () => {
    expect(reviewerConcentration([])).toEqual({ hhi: 0, perReviewer: [] });
  });

  it('yields hhi ~= 1 when one reviewer does all reviews', () => {
    const reviews = [makeReview('alice'), makeReview('alice'), makeReview('alice')];
    const { hhi, perReviewer } = reviewerConcentration(reviews);
    expect(hhi).toBeCloseTo(1, 10);
    expect(perReviewer).toEqual([{ reviewer: 'alice', count: 3 }]);
  });

  it('yields hhi ~= 1/n for an even distribution', () => {
    const reviews = [
      makeReview('alice'),
      makeReview('bob'),
      makeReview('carol'),
      makeReview('dave'),
    ];
    const { hhi } = reviewerConcentration(reviews);
    expect(hhi).toBeCloseTo(0.25, 10); // 1/4
  });

  it('sorts perReviewer by count descending', () => {
    const reviews = [
      makeReview('alice'),
      makeReview('bob'),
      makeReview('bob'),
      makeReview('carol'),
      makeReview('carol'),
      makeReview('carol'),
    ];
    const { perReviewer } = reviewerConcentration(reviews);
    expect(perReviewer).toEqual([
      { reviewer: 'carol', count: 3 },
      { reviewer: 'bob', count: 2 },
      { reviewer: 'alice', count: 1 },
    ]);
  });
});
