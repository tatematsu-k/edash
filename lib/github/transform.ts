/**
 * GraphQL レスポンス（PRノード）-> 正規化テーブル insert 用フィールドへの純粋変換。
 * GitHub の知識をここに閉じ込め、DB 依存も副作用も持たない。重点テスト対象。
 */

const UNKNOWN_LOGIN = 'unknown';

/** GraphQL の Actor（author）。削除ユーザー等で null になりうる。 */
export interface RawActor {
  login: string;
}

export interface RawReview {
  databaseId: number;
  author: RawActor | null;
  state: string;
  submittedAt: string;
}

export interface RawReactions {
  totalCount: number;
}

export interface RawComment {
  databaseId: number;
  author: RawActor | null;
  body: string;
  path: string | null;
  createdAt: string;
  reactions: RawReactions;
}

export interface RawReviewThread {
  isResolved: boolean;
  comments: { nodes: RawComment[] };
}

export interface RawTimelineItem {
  __typename: string;
}

/** repository.pullRequests.nodes[] の 1 要素。 */
export interface RawPullRequest {
  number: number;
  databaseId: number;
  title: string;
  state: string;
  author: RawActor | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  createdAt: string;
  mergedAt: string | null;
  closedAt: string | null;
  updatedAt: string;
  reviews: { nodes: RawReview[] };
  reviewThreads: { nodes: RawReviewThread[] };
  timelineItems: { nodes: RawTimelineItem[] };
}

/** pull_requests テーブルの insert 用フィールド（id / repo_id は収集側で付与）。 */
export interface NormalizedPR {
  githubId: number;
  number: number;
  authorLogin: string;
  title: string;
  state: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  reopenedCount: number;
  createdAt: Date;
  firstReviewAt: Date | null;
  mergedAt: Date | null;
  closedAt: Date | null;
  updatedAt: Date;
}

/** reviews テーブルの insert 用フィールド（id / pr_id は収集側で付与）。 */
export interface NormalizedReview {
  githubId: number;
  reviewerLogin: string;
  state: string;
  submittedAt: Date;
}

/** review_comments テーブルの insert 用フィールド（id / pr_id は収集側で付与）。 */
export interface NormalizedComment {
  githubId: number;
  authorLogin: string;
  body: string;
  length: number;
  hasInlineRef: boolean;
  isResolved: boolean;
  reactionsCount: number;
  triggeredChange: boolean;
  createdAt: Date;
}

export interface TransformResult {
  pr: NormalizedPR;
  reviews: NormalizedReview[];
  comments: NormalizedComment[];
}

function loginOf(actor: RawActor | null | undefined): string {
  return actor?.login ?? UNKNOWN_LOGIN;
}

function toDate(iso: string): Date {
  return new Date(iso);
}

function toDateOrNull(iso: string | null | undefined): Date | null {
  return iso ? new Date(iso) : null;
}

export function transformPullRequest(raw: RawPullRequest): TransformResult {
  const reviewNodes = raw.reviews?.nodes ?? [];
  const reviews: NormalizedReview[] = reviewNodes.map((r) => ({
    githubId: r.databaseId,
    reviewerLogin: loginOf(r.author),
    state: r.state,
    submittedAt: toDate(r.submittedAt),
  }));

  // 初回レビュー時刻 = レビューの submittedAt の最小値（無ければ null）
  const firstReviewAt =
    reviews.length === 0
      ? null
      : new Date(Math.min(...reviews.map((r) => r.submittedAt.getTime())));

  // reviewThreads をフラット化してコメントを正規化。
  const threads = raw.reviewThreads?.nodes ?? [];
  const comments: NormalizedComment[] = [];
  for (const thread of threads) {
    const commentNodes = thread.comments?.nodes ?? [];
    for (const c of commentNodes) {
      const body = c.body ?? '';
      comments.push({
        githubId: c.databaseId,
        authorLogin: loginOf(c.author),
        body,
        length: body.length,
        hasInlineRef: c.path != null,
        isResolved: thread.isResolved,
        reactionsCount: c.reactions?.totalCount ?? 0,
        // MVP では変更誘発判定（コメント時刻と近傍コミットの前後関係）は未実装のため
        // 一律 false。後処理バッチで更新する想定（design 7章）。
        triggeredChange: false,
        createdAt: toDate(c.createdAt),
      });
    }
  }

  // timelineItems は REOPENED_EVENT のみ取得しているが、念のため typename で絞る。
  const reopenedCount = (raw.timelineItems?.nodes ?? []).filter(
    (n) => n.__typename === 'ReopenedEvent',
  ).length;

  const pr: NormalizedPR = {
    githubId: raw.databaseId,
    number: raw.number,
    authorLogin: loginOf(raw.author),
    title: raw.title ?? '',
    state: raw.state,
    additions: raw.additions,
    deletions: raw.deletions,
    changedFiles: raw.changedFiles,
    reopenedCount,
    createdAt: toDate(raw.createdAt),
    firstReviewAt,
    mergedAt: toDateOrNull(raw.mergedAt),
    closedAt: toDateOrNull(raw.closedAt),
    updatedAt: toDate(raw.updatedAt),
  };

  return { pr, reviews, comments };
}
