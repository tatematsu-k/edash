import { pullRequests, reviews, reviewComments, syncState } from '../../db/schema';
import { PULL_REQUESTS_QUERY } from './queries';
import { transformPullRequest, type RawPullRequest } from './transform';
import { msUntilReset, shouldThrottle } from './rateLimit';

/**
 * リポジトリ単位の PR/レビュー/コメント収集。
 *
 * - GraphQL をカーソルページネーションで回し、各PRを正規化して upsert する。
 * - 各ページ後に rateLimit を見て、残量が閾値割れなら resetAt まで待機する。
 * - sync_state を running -> success/error で更新し、最終カーソルを保存する。
 * - DB / graphql は最小インターフェースで注入し、実DB・実APIなしでテストできる。
 */

// ---- 注入用の最小インターフェース（drizzle / @octokit/graphql の形に構造的に一致） ----

interface OnConflictConfig {
  target: unknown;
  set?: Record<string, unknown>;
  where?: unknown;
}

interface ConflictResult extends PromiseLike<unknown[]> {
  returning(columns?: Record<string, unknown>): PromiseLike<Array<{ id: number }>>;
}

interface ValuesResult extends PromiseLike<unknown[]> {
  onConflictDoUpdate(config: OnConflictConfig): ConflictResult;
  onConflictDoNothing(config?: OnConflictConfig): ConflictResult;
}

interface InsertBuilder {
  values(values: Record<string, unknown> | Array<Record<string, unknown>>): ValuesResult;
}

export interface DbLike {
  insert(table: unknown): InsertBuilder;
}

export type GraphqlLike = <ResponseData>(
  query: string,
  variables?: Record<string, unknown>,
) => Promise<ResponseData>;

// ---- GraphQL レスポンスの型 ----

interface PullRequestsResponse {
  repository: {
    pullRequests: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: RawPullRequest[];
    };
  };
  rateLimit: { cost: number; remaining: number; resetAt: string };
}

export interface CollectRepoArgs {
  db: DbLike;
  graphql: GraphqlLike;
  owner: string;
  name: string;
  repoId: number;
  /** 取得するページ数の上限（初回制御・テスト用）。未指定なら全件。 */
  pageLimit?: number;
  /** 1ページのPR件数。 */
  pageSize?: number;
  /** レート残量がこの値未満になったら resetAt まで待機する。 */
  rateLimitThreshold?: number;
  /** 待機関数（注入可能。既定は setTimeout）。 */
  sleep?: (ms: number) => Promise<void>;
  /** 現在時刻取得（注入可能。テスト用）。 */
  now?: () => number;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function upsertSyncState(
  db: DbLike,
  values: Record<string, unknown>,
): Promise<void> {
  const { repoId, ...rest } = values;
  await db
    .insert(syncState)
    .values(values)
    .onConflictDoUpdate({ target: syncState.repoId, set: rest });
}

export async function collectRepo(args: CollectRepoArgs): Promise<{ prCount: number }> {
  const {
    db,
    graphql,
    owner,
    name,
    repoId,
    pageLimit,
    pageSize = 50,
    rateLimitThreshold = 100,
    sleep = defaultSleep,
    now = Date.now,
  } = args;

  await upsertSyncState(db, { repoId, lastStatus: 'running', lastError: null });

  let prCount = 0;
  let after: string | null = null;
  let lastCursor: string | null = null;
  let page = 0;

  try {
    for (;;) {
      if (pageLimit != null && page >= pageLimit) break;

      const data: PullRequestsResponse = await graphql<PullRequestsResponse>(
        PULL_REQUESTS_QUERY,
        {
          owner,
          name,
          first: pageSize,
          after,
        },
      );

      const connection = data.repository.pullRequests;
      const nodes = connection.nodes ?? [];

      for (const node of nodes) {
        const { pr, reviews: prReviews, comments } = transformPullRequest(node);

        const inserted = await db
          .insert(pullRequests)
          .values({ ...pr, repoId })
          .onConflictDoUpdate({
            target: pullRequests.githubId,
            set: {
              title: pr.title,
              state: pr.state,
              additions: pr.additions,
              deletions: pr.deletions,
              changedFiles: pr.changedFiles,
              reopenedCount: pr.reopenedCount,
              firstReviewAt: pr.firstReviewAt,
              mergedAt: pr.mergedAt,
              closedAt: pr.closedAt,
              updatedAt: pr.updatedAt,
            },
          })
          .returning({ id: pullRequests.id });

        const prId = inserted[0]?.id;

        for (const r of prReviews) {
          await db
            .insert(reviews)
            .values({ ...r, prId })
            .onConflictDoUpdate({
              target: reviews.githubId,
              set: { state: r.state, submittedAt: r.submittedAt },
            });
        }

        for (const c of comments) {
          await db
            .insert(reviewComments)
            .values({ ...c, prId })
            .onConflictDoUpdate({
              target: reviewComments.githubId,
              set: {
                body: c.body,
                length: c.length,
                hasInlineRef: c.hasInlineRef,
                isResolved: c.isResolved,
                reactionsCount: c.reactionsCount,
                triggeredChange: c.triggeredChange,
              },
            });
        }

        prCount += 1;
      }

      const { hasNextPage, endCursor } = connection.pageInfo;
      if (endCursor) lastCursor = endCursor;
      page += 1;

      // レート制限制御: 残量が閾値割れなら resetAt まで待機する（design 6章）。
      const { remaining, resetAt } = data.rateLimit;
      if (shouldThrottle(remaining, rateLimitThreshold)) {
        await sleep(msUntilReset(resetAt, now()));
      }

      if (!hasNextPage) break;
      after = endCursor;
    }

    await upsertSyncState(db, {
      repoId,
      lastCursor,
      lastStatus: 'success',
      lastSyncedAt: new Date(now()),
      lastError: null,
    });

    return { prCount };
  } catch (err) {
    await upsertSyncState(db, {
      repoId,
      lastCursor,
      lastStatus: 'error',
      lastError: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}
