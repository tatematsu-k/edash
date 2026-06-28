import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  pullRequests,
  reviews,
  reviewComments,
  repositories,
  teams,
  teamRepositories,
} from '@/db/schema';
import * as metrics from '@/lib/metrics';

/**
 * ダッシュボード用の集計データを組み立てる。
 *
 * 設計の憲法に従い、レビュー有用性は「個人ランキング」ではなく
 * チーム集計（平均スコア・実質コメント比率）として返す。
 * 個人別の有用性は API では `usefulnessByReviewer` として参照可能だが、
 * UI ではボトルネック/負荷の観点でのみ用いる。
 */

export interface DashboardData {
  filterRepoId: number | null;
  filterTeamId: number | null;
  repos: { id: number; fullName: string }[];
  teams: { id: number; name: string; slug: string }[];
  totals: {
    prs: number;
    merged: number;
    open: number;
    reviews: number;
    comments: number;
    contributors: number;
  };
  throughput: { week: string; count: number }[];
  cycleTime: { stage: 'waitingReview' | 'reviewing' | 'total'; medianMs: number; p90Ms: number }[];
  firstReviewLatency: { medianMs: number; p90Ms: number };
  sizeDistribution: { bucket: string; count: number }[];
  usefulness: {
    teamAvgScore: number;
    substantiveCount: number;
    boilerplateCount: number;
    substantiveRatio: number;
  };
  usefulnessByReviewer: { reviewer: string; avgScore: number; usefulCount: number }[];
  concentration: { hhi: number; perReviewer: { reviewer: string; count: number }[] };
}

export async function getDashboardData(
  opts: { repoId?: number; teamId?: number } = {},
): Promise<DashboardData> {
  const { repoId, teamId } = opts;

  const repoRows = await db
    .select({ id: repositories.id, fullName: repositories.fullName })
    .from(repositories)
    .orderBy(repositories.fullName);

  const teamRows = await db
    .select({ id: teams.id, name: teams.name, slug: teams.slug })
    .from(teams)
    .orderBy(teams.name);

  // 対象PRの解決: teamId優先（チームの全repoを横断）→ repoId → 全体。
  let prRows;
  if (teamId != null) {
    const teamRepoRows = await db
      .select({ repoId: teamRepositories.repoId })
      .from(teamRepositories)
      .where(eq(teamRepositories.teamId, teamId));
    const repoIds = teamRepoRows.map((r) => r.repoId);
    prRows =
      repoIds.length > 0
        ? await db.select().from(pullRequests).where(inArray(pullRequests.repoId, repoIds))
        : [];
  } else if (repoId != null) {
    prRows = await db.select().from(pullRequests).where(eq(pullRequests.repoId, repoId));
  } else {
    prRows = await db.select().from(pullRequests);
  }

  const prIds = prRows.map((p) => p.id);
  const reviewRows =
    prIds.length > 0
      ? await db.select().from(reviews).where(inArray(reviews.prId, prIds))
      : [];
  const commentRows =
    prIds.length > 0
      ? await db.select().from(reviewComments).where(inArray(reviewComments.prId, prIds))
      : [];

  // チーム集計のレビュー有用性
  const substantive = commentRows.filter((c) => !metrics.isBoilerplateComment(c.body));
  const scores = substantive.map((c) => metrics.reviewUsefulnessScore(c));
  const teamAvgScore =
    scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const boilerplateCount = commentRows.length - substantive.length;

  const contributors = new Set(prRows.map((p) => p.authorLogin)).size;
  const merged = prRows.filter((p) => p.mergedAt != null).length;

  return {
    filterRepoId: repoId ?? null,
    filterTeamId: teamId ?? null,
    repos: repoRows,
    teams: teamRows,
    totals: {
      prs: prRows.length,
      merged,
      open: prRows.length - merged,
      reviews: reviewRows.length,
      comments: commentRows.length,
      contributors,
    },
    throughput: metrics.throughputByWeek(prRows),
    cycleTime: metrics.cycleTimeSummary(prRows),
    firstReviewLatency: metrics.firstReviewLatencySummary(prRows),
    sizeDistribution: metrics.prSizeDistribution(prRows),
    usefulness: {
      teamAvgScore,
      substantiveCount: substantive.length,
      boilerplateCount,
      substantiveRatio:
        commentRows.length > 0 ? substantive.length / commentRows.length : 0,
    },
    usefulnessByReviewer: metrics.reviewUsefulnessByReviewer(commentRows),
    concentration: metrics.reviewerConcentration(reviewRows),
  };
}
