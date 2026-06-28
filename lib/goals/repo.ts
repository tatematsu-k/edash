import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  goals,
  pullRequests,
  reviews,
  reviewComments,
  teamRepositories,
  members,
  type Goal,
  type PullRequest,
  type Review,
  type ReviewComment,
} from '@/db/schema';
import {
  computeMetricValue,
  achievementRatio,
  periodOverPeriodDelta,
  distanceToTarget,
  METRIC_LABELS,
  type MetricKey,
} from './metrics';
import { computeBaseline } from './baseline';

/**
 * KPI目標のデータ層: CRUD と、対象PR集合の解決・進捗算出。
 * 現在値・トレンドは保存せず、既存の純粋関数で都度算出する。
 */

export interface NewGoalInput {
  scope: 'team' | 'personal';
  teamId?: number | null;
  memberId?: number | null;
  repoId?: number | null;
  metricKey: MetricKey;
  direction: 'increase' | 'decrease';
  targetValue?: number | null;
  unit: string;
  periodType: 'quarter' | 'month';
  periodStart: Date;
  periodEnd: Date;
  guardrailMetricKey?: string | null;
  visibility: 'shared' | 'private';
  note?: string | null;
  createdBy?: string | null;
}

export interface GoalWithProgress {
  goal: Goal;
  metricLabel: string;
  current: number;
  baseline: number | null;
  achievement: number | null; // 0..1 or null
  delta: { abs: number; pct: number } | null;
  distance: number | null;
}

/** 目標スコープに対応するrepoId配列を解決する（repo指定→単一 / team→team_repositories / なし→全repo）。 */
async function resolveRepoIds(goal: {
  repoId: number | null;
  teamId: number | null;
}): Promise<number[] | 'all'> {
  if (goal.repoId != null) return [goal.repoId];
  if (goal.teamId != null) {
    const rows = await db
      .select({ repoId: teamRepositories.repoId })
      .from(teamRepositories)
      .where(eq(teamRepositories.teamId, goal.teamId));
    return rows.map((r) => r.repoId);
  }
  return 'all';
}

/** memberId から GitHub login を引く（個人目標のauthor絞り込み用）。 */
async function resolveMemberLogin(memberId: number | null): Promise<string | null> {
  if (memberId == null) return null;
  const rows = await db
    .select({ login: members.login })
    .from(members)
    .where(eq(members.id, memberId))
    .limit(1);
  return rows[0]?.login ?? null;
}

/** 目標の対象となる全期間の生データ（repoスコープ + 個人ならauthor絞り込み）を取得する。 */
async function fetchDataset(goal: {
  scope: string;
  repoId: number | null;
  teamId: number | null;
  memberId: number | null;
}): Promise<{ prs: PullRequest[]; reviews: Review[]; comments: ReviewComment[] }> {
  const repoIds = await resolveRepoIds(goal);
  if (Array.isArray(repoIds) && repoIds.length === 0) {
    return { prs: [], reviews: [], comments: [] };
  }

  const authorLogin = goal.scope === 'personal' ? await resolveMemberLogin(goal.memberId) : null;

  const conditions = [];
  if (Array.isArray(repoIds)) conditions.push(inArray(pullRequests.repoId, repoIds));
  if (authorLogin) conditions.push(eq(pullRequests.authorLogin, authorLogin));

  const prs = await (conditions.length > 0
    ? db.select().from(pullRequests).where(and(...conditions))
    : db.select().from(pullRequests));

  const prIds = prs.map((p) => p.id);
  const reviewRows =
    prIds.length > 0
      ? await db.select().from(reviews).where(inArray(reviews.prId, prIds))
      : [];
  const commentRows =
    prIds.length > 0
      ? await db.select().from(reviewComments).where(inArray(reviewComments.prId, prIds))
      : [];

  return { prs, reviews: reviewRows, comments: commentRows };
}

/** 直前の同じ長さの期間 [prevStart, prevEnd) を返す。 */
function previousPeriod(start: Date, end: Date): { start: Date; end: Date } {
  const length = end.getTime() - start.getTime();
  return { start: new Date(start.getTime() - length), end: new Date(start.getTime()) };
}

/** 目標作成。作成時点で前期実測をベースラインとして固定保存する。 */
export async function createGoal(input: NewGoalInput): Promise<number> {
  const dataset = await fetchDataset({
    scope: input.scope,
    repoId: input.repoId ?? null,
    teamId: input.teamId ?? null,
    memberId: input.memberId ?? null,
  });
  const prev = previousPeriod(input.periodStart, input.periodEnd);
  const baselineValue = computeBaseline(input.metricKey, dataset, prev);

  const [row] = await db
    .insert(goals)
    .values({
      scope: input.scope,
      teamId: input.teamId ?? null,
      memberId: input.memberId ?? null,
      repoId: input.repoId ?? null,
      metricKey: input.metricKey,
      direction: input.direction,
      targetValue: input.targetValue ?? null,
      unit: input.unit,
      baselineValue,
      baselineCapturedAt: new Date(),
      periodType: input.periodType,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      guardrailMetricKey: input.guardrailMetricKey ?? null,
      visibility: input.visibility,
      note: input.note ?? null,
      createdBy: input.createdBy ?? null,
    })
    .returning({ id: goals.id });
  return row.id;
}

export async function deleteGoal(id: number): Promise<void> {
  await db.delete(goals).where(eq(goals.id, id));
}

/** 1件の目標について現在値と進捗を算出する。 */
async function computeProgress(goal: Goal): Promise<GoalWithProgress> {
  const dataset = await fetchDataset(goal);
  const current = computeBaseline(goal.metricKey as MetricKey, dataset, {
    start: goal.periodStart,
    end: goal.periodEnd,
  });
  const baseline = goal.baselineValue;
  const direction = goal.direction as 'increase' | 'decrease';

  return {
    goal,
    metricLabel: METRIC_LABELS[goal.metricKey as MetricKey] ?? goal.metricKey,
    current,
    baseline,
    achievement:
      baseline != null
        ? achievementRatio({ baseline, current, target: goal.targetValue, direction })
        : null,
    delta: baseline != null ? periodOverPeriodDelta(baseline, current) : null,
    distance: distanceToTarget(current, goal.targetValue, direction),
  };
}

/**
 * 閲覧者に見える目標一覧と進捗を返す。
 * - team目標(visibility shared): 全員。
 * - personal目標: 本人(viewerLogin一致) または admin のみ。
 */
export async function listGoalsWithProgress(opts: {
  viewerLogin: string | null;
  isAdmin: boolean;
}): Promise<GoalWithProgress[]> {
  const allGoals = await db.select().from(goals).orderBy(goals.createdAt);

  // 個人目標の閲覧可否判定のため memberId→login を一括解決
  const memberIds = Array.from(
    new Set(allGoals.filter((g) => g.memberId != null).map((g) => g.memberId as number)),
  );
  const memberRows =
    memberIds.length > 0
      ? await db
          .select({ id: members.id, login: members.login })
          .from(members)
          .where(inArray(members.id, memberIds))
      : [];
  const loginById = new Map(memberRows.map((m) => [m.id, m.login]));

  const visible = allGoals.filter((g) => {
    if (g.scope !== 'personal') return true;
    if (opts.isAdmin) return true;
    const login = g.memberId != null ? loginById.get(g.memberId) : null;
    return login != null && login === opts.viewerLogin;
  });

  return Promise.all(visible.map((g) => computeProgress(g)));
}
