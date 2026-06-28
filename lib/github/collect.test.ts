import { describe, it, expect, vi } from 'vitest';
import { collectRepo, type DbLike, type GraphqlLike } from './collect';
import { pullRequests, reviews, reviewComments, syncState } from '../../db/schema';
import type { RawPullRequest } from './transform';

function makeRawPR(databaseId: number, number: number): RawPullRequest {
  return {
    number,
    databaseId,
    title: `PR ${number}`,
    state: 'MERGED',
    author: { login: 'alice' },
    additions: 10,
    deletions: 2,
    changedFiles: 1,
    createdAt: '2026-06-01T10:00:00.000Z',
    mergedAt: '2026-06-02T10:00:00.000Z',
    closedAt: '2026-06-02T10:00:00.000Z',
    updatedAt: '2026-06-02T10:00:00.000Z',
    reviews: {
      nodes: [
        {
          databaseId: databaseId * 10 + 1,
          author: { login: 'bob' },
          state: 'APPROVED',
          submittedAt: '2026-06-01T12:00:00.000Z',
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
                databaseId: databaseId * 100 + 1,
                author: { login: 'bob' },
                body: 'comment',
                path: 'a.ts',
                createdAt: '2026-06-01T11:00:00.000Z',
                reactions: { totalCount: 1 },
              },
            ],
          },
        },
      ],
    },
    timelineItems: { nodes: [] },
  };
}

interface InsertCall {
  table: unknown;
  values: Record<string, unknown>;
  conflict?: unknown;
}

function makeMockDb() {
  const inserts: InsertCall[] = [];
  let idSeq = 1000;

  const db = {
    insert(table: unknown) {
      return {
        values(values: Record<string, unknown>) {
          const record: InsertCall = { table, values };
          inserts.push(record);
          const id = idSeq++;
          const conflict = (config: unknown) => {
            record.conflict = config;
            const p = Promise.resolve([]) as Promise<unknown[]> & {
              returning?: () => Promise<Array<{ id: number }>>;
            };
            p.returning = () => Promise.resolve([{ id }]);
            return p;
          };
          return {
            onConflictDoUpdate: conflict,
            onConflictDoNothing: conflict,
          };
        },
      };
    },
  } as unknown as DbLike;

  const byTable = (t: unknown) => inserts.filter((i) => i.table === t);
  return { db, inserts, byTable };
}

interface PageSpec {
  prs: RawPullRequest[];
  hasNextPage: boolean;
  endCursor: string | null;
  remaining: number;
}

function makeMockGraphql(pages: PageSpec[]) {
  const calls: Array<Record<string, unknown> | undefined> = [];
  let page = 0;
  const graphql = vi.fn(async (_query: string, variables?: Record<string, unknown>) => {
    calls.push(variables);
    const spec = pages[page];
    page += 1;
    return {
      repository: {
        pullRequests: {
          pageInfo: { hasNextPage: spec.hasNextPage, endCursor: spec.endCursor },
          nodes: spec.prs,
        },
      },
      rateLimit: {
        cost: 1,
        remaining: spec.remaining,
        resetAt: '2026-06-28T01:00:00.000Z',
      },
    };
  }) as unknown as GraphqlLike;
  return { graphql, calls: calls as Array<Record<string, unknown> | undefined> };
}

describe('collectRepo', () => {
  it('upserts all PRs across two pages and fetches the second page with the cursor', async () => {
    const { db, byTable } = makeMockDb();
    const { graphql, calls } = makeMockGraphql([
      { prs: [makeRawPR(1, 1), makeRawPR(2, 2)], hasNextPage: true, endCursor: 'cursor1', remaining: 5000 },
      { prs: [makeRawPR(3, 3)], hasNextPage: false, endCursor: 'cursor2', remaining: 5000 },
    ]);

    const result = await collectRepo({ db, graphql, owner: 'acme', name: 'repo', repoId: 7 });

    expect(result.prCount).toBe(3);

    // (b) 2ページ目が cursor1 を after に取得されている
    expect((graphql as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(2);
    expect(calls[0]?.after).toBeNull();
    expect(calls[1]?.after).toBe('cursor1');

    // (a) 全PR / レビュー / コメントが upsert されている
    const prInserts = byTable(pullRequests);
    expect(prInserts).toHaveLength(3);
    expect(prInserts.map((i) => i.values.githubId).sort()).toEqual([1, 2, 3]);
    // repoId が付与されている
    expect(prInserts.every((i) => i.values.repoId === 7)).toBe(true);

    expect(byTable(reviews)).toHaveLength(3);
    expect(byTable(reviewComments)).toHaveLength(3);

    // review / comment に prId（PR insert の returning id）が紐づいている
    expect(byTable(reviews).every((i) => typeof i.values.prId === 'number')).toBe(true);
    expect(byTable(reviewComments).every((i) => typeof i.values.prId === 'number')).toBe(true);
  });

  it('writes sync_state running -> success with the last cursor', async () => {
    const { db, byTable } = makeMockDb();
    const { graphql } = makeMockGraphql([
      { prs: [makeRawPR(1, 1)], hasNextPage: false, endCursor: 'finalCursor', remaining: 5000 },
    ]);

    await collectRepo({ db, graphql, owner: 'acme', name: 'repo', repoId: 7 });

    const syncInserts = byTable(syncState);
    expect(syncInserts).toHaveLength(2);
    expect(syncInserts[0].values.lastStatus).toBe('running');
    expect(syncInserts[1].values.lastStatus).toBe('success');
    expect(syncInserts[1].values.lastCursor).toBe('finalCursor');
  });

  it('sleeps until reset when remaining drops below the threshold', async () => {
    const { db } = makeMockDb();
    const { graphql } = makeMockGraphql([
      { prs: [makeRawPR(1, 1)], hasNextPage: true, endCursor: 'c1', remaining: 10 },
      { prs: [makeRawPR(2, 2)], hasNextPage: false, endCursor: 'c2', remaining: 5000 },
    ]);
    const sleep = vi.fn(async () => {});
    const now = () => Date.parse('2026-06-28T00:59:00.000Z'); // resetAt まで 60s

    await collectRepo({
      db,
      graphql,
      owner: 'acme',
      name: 'repo',
      repoId: 7,
      sleep,
      now,
    });

    // (c) 1ページ目で throttle され sleep が呼ばれる
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(60_000);
  });

  it('respects pageLimit', async () => {
    const { db, byTable } = makeMockDb();
    const { graphql } = makeMockGraphql([
      { prs: [makeRawPR(1, 1)], hasNextPage: true, endCursor: 'c1', remaining: 5000 },
      { prs: [makeRawPR(2, 2)], hasNextPage: true, endCursor: 'c2', remaining: 5000 },
    ]);

    const result = await collectRepo({
      db,
      graphql,
      owner: 'acme',
      name: 'repo',
      repoId: 7,
      pageLimit: 1,
    });

    expect(result.prCount).toBe(1);
    expect(byTable(pullRequests)).toHaveLength(1);
  });

  it('records error in sync_state and rethrows on graphql failure', async () => {
    const { db, byTable } = makeMockDb();
    const graphql = vi.fn(async () => {
      throw new Error('boom');
    }) as unknown as GraphqlLike;

    await expect(
      collectRepo({ db, graphql, owner: 'acme', name: 'repo', repoId: 7 }),
    ).rejects.toThrow('boom');

    const syncInserts = byTable(syncState);
    expect(syncInserts[syncInserts.length - 1].values.lastStatus).toBe('error');
    expect(syncInserts[syncInserts.length - 1].values.lastError).toBe('boom');
  });
});
