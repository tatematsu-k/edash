import { describe, it, expect } from 'vitest';
import { transformPullRequest, type RawPullRequest } from './transform';

function makeRawPR(overrides: Partial<RawPullRequest> = {}): RawPullRequest {
  return {
    number: 42,
    databaseId: 1001,
    title: 'Add feature',
    state: 'MERGED',
    author: { login: 'alice' },
    additions: 120,
    deletions: 30,
    changedFiles: 5,
    createdAt: '2026-06-01T10:00:00.000Z',
    mergedAt: '2026-06-03T12:00:00.000Z',
    closedAt: '2026-06-03T12:00:00.000Z',
    updatedAt: '2026-06-03T12:00:00.000Z',
    reviews: {
      nodes: [
        {
          databaseId: 2001,
          author: { login: 'bob' },
          state: 'APPROVED',
          submittedAt: '2026-06-02T09:00:00.000Z',
        },
        {
          databaseId: 2002,
          author: { login: 'carol' },
          state: 'COMMENTED',
          submittedAt: '2026-06-01T15:00:00.000Z',
        },
      ],
    },
    reviewThreads: {
      nodes: [
        {
          isResolved: true,
          comments: {
            nodes: [
              {
                databaseId: 3001,
                author: { login: 'bob' },
                body: 'Please rename this',
                path: 'src/index.ts',
                createdAt: '2026-06-02T08:00:00.000Z',
                reactions: { totalCount: 2 },
              },
            ],
          },
        },
        {
          isResolved: false,
          comments: {
            nodes: [
              {
                databaseId: 3002,
                author: { login: 'carol' },
                body: 'nit',
                path: null,
                createdAt: '2026-06-02T08:30:00.000Z',
                reactions: { totalCount: 0 },
              },
            ],
          },
        },
      ],
    },
    timelineItems: {
      nodes: [{ __typename: 'ReopenedEvent' }],
    },
    ...overrides,
  };
}

describe('transformPullRequest', () => {
  it('normalizes a complete PR node', () => {
    const { pr, reviews, comments } = transformPullRequest(makeRawPR());

    expect(pr.githubId).toBe(1001);
    expect(pr.number).toBe(42);
    expect(pr.authorLogin).toBe('alice');
    expect(pr.title).toBe('Add feature');
    expect(pr.state).toBe('MERGED');
    expect(pr.additions).toBe(120);
    expect(pr.deletions).toBe(30);
    expect(pr.changedFiles).toBe(5);
    expect(pr.createdAt).toBeInstanceOf(Date);
    expect(pr.createdAt.toISOString()).toBe('2026-06-01T10:00:00.000Z');
    expect(pr.mergedAt?.toISOString()).toBe('2026-06-03T12:00:00.000Z');
    expect(pr.closedAt?.toISOString()).toBe('2026-06-03T12:00:00.000Z');
    expect(pr.updatedAt.toISOString()).toBe('2026-06-03T12:00:00.000Z');

    expect(reviews).toHaveLength(2);
    expect(comments).toHaveLength(2);
  });

  it('uses the minimum submittedAt as firstReviewAt', () => {
    const { pr } = transformPullRequest(makeRawPR());
    // carol の 06-01T15:00 が最小値
    expect(pr.firstReviewAt?.toISOString()).toBe('2026-06-01T15:00:00.000Z');
  });

  it('counts REOPENED_EVENT timeline items into reopenedCount', () => {
    const raw = makeRawPR({
      timelineItems: {
        nodes: [
          { __typename: 'ReopenedEvent' },
          { __typename: 'ReopenedEvent' },
          { __typename: 'ReopenedEvent' },
        ],
      },
    });
    expect(transformPullRequest(raw).pr.reopenedCount).toBe(3);
  });

  it('falls back to "unknown" when author is null (deleted user)', () => {
    const raw = makeRawPR({
      author: null,
      reviews: {
        nodes: [
          {
            databaseId: 2003,
            author: null,
            state: 'COMMENTED',
            submittedAt: '2026-06-02T09:00:00.000Z',
          },
        ],
      },
      reviewThreads: {
        nodes: [
          {
            isResolved: false,
            comments: {
              nodes: [
                {
                  databaseId: 3003,
                  author: null,
                  body: 'x',
                  path: null,
                  createdAt: '2026-06-02T09:00:00.000Z',
                  reactions: { totalCount: 0 },
                },
              ],
            },
          },
        ],
      },
    });
    const { pr, reviews, comments } = transformPullRequest(raw);
    expect(pr.authorLogin).toBe('unknown');
    expect(reviews[0].reviewerLogin).toBe('unknown');
    expect(comments[0].authorLogin).toBe('unknown');
  });

  it('returns null firstReviewAt and empty reviews when there are no reviews', () => {
    const raw = makeRawPR({ reviews: { nodes: [] } });
    const { pr, reviews } = transformPullRequest(raw);
    expect(reviews).toEqual([]);
    expect(pr.firstReviewAt).toBeNull();
  });

  it('returns empty comments when there are no review threads', () => {
    const raw = makeRawPR({ reviewThreads: { nodes: [] } });
    expect(transformPullRequest(raw).comments).toEqual([]);
  });

  it('derives comment fields: length, hasInlineRef, isResolved, reactionsCount, triggeredChange', () => {
    const { comments } = transformPullRequest(makeRawPR());

    const inline = comments.find((c) => c.githubId === 3001)!;
    expect(inline.length).toBe('Please rename this'.length);
    expect(inline.hasInlineRef).toBe(true);
    expect(inline.isResolved).toBe(true);
    expect(inline.reactionsCount).toBe(2);
    expect(inline.triggeredChange).toBe(false); // MVP は常に false

    const nonInline = comments.find((c) => c.githubId === 3002)!;
    expect(nonInline.hasInlineRef).toBe(false);
    expect(nonInline.isResolved).toBe(false);
    expect(nonInline.reactionsCount).toBe(0);
  });

  it('handles null mergedAt / closedAt (open PR)', () => {
    const raw = makeRawPR({ state: 'OPEN', mergedAt: null, closedAt: null });
    const { pr } = transformPullRequest(raw);
    expect(pr.mergedAt).toBeNull();
    expect(pr.closedAt).toBeNull();
  });
});
