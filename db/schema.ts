import {
  pgTable,
  serial,
  bigint,
  integer,
  doublePrecision,
  text,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  primaryKey,
} from 'drizzle-orm/pg-core';

/**
 * 正規化テーブル群。
 * 設計方針: 生データを保持し、指標は集計クエリ / 純粋関数で導出する。
 * チーム展開を見据え members/teams/team_memberships を最初から用意する（MVPでは主に空）。
 */

export const repositories = pgTable(
  'repositories',
  {
    id: serial('id').primaryKey(),
    githubId: bigint('github_id', { mode: 'number' }).notNull(),
    owner: text('owner').notNull(),
    name: text('name').notNull(),
    fullName: text('full_name').notNull(),
    defaultBranch: text('default_branch').notNull().default('main'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    githubIdIdx: uniqueIndex('repositories_github_id_idx').on(t.githubId),
    fullNameIdx: uniqueIndex('repositories_full_name_idx').on(t.fullName),
  }),
);

export const members = pgTable(
  'members',
  {
    id: serial('id').primaryKey(),
    githubId: bigint('github_id', { mode: 'number' }).notNull(),
    login: text('login').notNull(),
    name: text('name'),
    avatarUrl: text('avatar_url'),
    // 認証(OneLogin)のemail claimと対応。個人目標の本人特定・role解決に使う。
    email: text('email'),
    // 認可ロール。アプリ側で管理する（IDPグループに依存しない）。
    role: text('role').notNull().default('member'), // 'admin' | 'member'
  },
  (t) => ({
    githubIdIdx: uniqueIndex('members_github_id_idx').on(t.githubId),
    loginIdx: uniqueIndex('members_login_idx').on(t.login),
    emailIdx: uniqueIndex('members_email_idx').on(t.email),
  }),
);

export const teams = pgTable(
  'teams',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
  },
  (t) => ({
    slugIdx: uniqueIndex('teams_slug_idx').on(t.slug),
  }),
);

export const teamMemberships = pgTable(
  'team_memberships',
  {
    teamId: integer('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.teamId, t.memberId] }),
  }),
);

export const pullRequests = pgTable(
  'pull_requests',
  {
    id: serial('id').primaryKey(),
    githubId: bigint('github_id', { mode: 'number' }).notNull(),
    repoId: integer('repo_id')
      .notNull()
      .references(() => repositories.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    authorLogin: text('author_login').notNull(),
    title: text('title').notNull().default(''),
    state: text('state').notNull(), // OPEN | CLOSED | MERGED
    additions: integer('additions').notNull().default(0),
    deletions: integer('deletions').notNull().default(0),
    changedFiles: integer('changed_files').notNull().default(0),
    reopenedCount: integer('reopened_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    firstReviewAt: timestamp('first_review_at', { withTimezone: true }),
    mergedAt: timestamp('merged_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => ({
    githubIdIdx: uniqueIndex('pull_requests_github_id_idx').on(t.githubId),
    repoNumberIdx: uniqueIndex('pull_requests_repo_number_idx').on(t.repoId, t.number),
    createdAtIdx: index('pull_requests_created_at_idx').on(t.createdAt),
    authorIdx: index('pull_requests_author_idx').on(t.authorLogin),
  }),
);

export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    githubId: bigint('github_id', { mode: 'number' }).notNull(),
    prId: integer('pr_id')
      .notNull()
      .references(() => pullRequests.id, { onDelete: 'cascade' }),
    reviewerLogin: text('reviewer_login').notNull(),
    state: text('state').notNull(), // APPROVED | CHANGES_REQUESTED | COMMENTED | DISMISSED
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull(),
  },
  (t) => ({
    githubIdIdx: uniqueIndex('reviews_github_id_idx').on(t.githubId),
    prIdx: index('reviews_pr_idx').on(t.prId),
    reviewerIdx: index('reviews_reviewer_idx').on(t.reviewerLogin),
  }),
);

export const reviewComments = pgTable(
  'review_comments',
  {
    id: serial('id').primaryKey(),
    githubId: bigint('github_id', { mode: 'number' }).notNull(),
    prId: integer('pr_id')
      .notNull()
      .references(() => pullRequests.id, { onDelete: 'cascade' }),
    authorLogin: text('author_login').notNull(),
    body: text('body').notNull().default(''),
    length: integer('length').notNull().default(0),
    hasInlineRef: boolean('has_inline_ref').notNull().default(false),
    isResolved: boolean('is_resolved').notNull().default(false),
    reactionsCount: integer('reactions_count').notNull().default(0),
    triggeredChange: boolean('triggered_change').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => ({
    githubIdIdx: uniqueIndex('review_comments_github_id_idx').on(t.githubId),
    prIdx: index('review_comments_pr_idx').on(t.prId),
    authorIdx: index('review_comments_author_idx').on(t.authorLogin),
  }),
);

// チーム↔リポジトリの紐付け（team_memberships と対称）。
// チームに属する複数repoのPRを横断集計するための主キー。
export const teamRepositories = pgTable(
  'team_repositories',
  {
    teamId: integer('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    repoId: integer('repo_id')
      .notNull()
      .references(() => repositories.id, { onDelete: 'cascade' }),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.teamId, t.repoId] }),
    repoIdx: index('team_repositories_repo_idx').on(t.repoId),
  }),
);

// KPI目標。現在値・トレンドは既存の純粋関数で都度算出するため、
// ここには「目標の定義（対象スコープ・指標・方向・目標値・ベースライン・期間）」のみ保存する。
export const goals = pgTable(
  'goals',
  {
    id: serial('id').primaryKey(),
    scope: text('scope').notNull(), // 'team' | 'personal'
    teamId: integer('team_id').references(() => teams.id, { onDelete: 'cascade' }),
    memberId: integer('member_id').references(() => members.id, { onDelete: 'cascade' }),
    repoId: integer('repo_id').references(() => repositories.id, { onDelete: 'cascade' }),
    metricKey: text('metric_key').notNull(),
    direction: text('direction').notNull(), // 'increase' | 'decrease'
    targetValue: doublePrecision('target_value'),
    unit: text('unit').notNull(), // 'ms' | 'count' | 'ratio' | 'index'
    baselineValue: doublePrecision('baseline_value'),
    baselineCapturedAt: timestamp('baseline_captured_at', { withTimezone: true }),
    periodType: text('period_type').notNull().default('quarter'), // 'quarter' | 'month'
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    guardrailMetricKey: text('guardrail_metric_key'),
    status: text('status').notNull().default('active'), // 'active' | 'achieved' | 'archived'
    visibility: text('visibility').notNull().default('shared'), // 'shared' | 'private'
    note: text('note'),
    createdBy: text('created_by'), // 作成者email
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    scopeIdx: index('goals_scope_idx').on(t.scope),
    teamIdx: index('goals_team_idx').on(t.teamId),
    memberIdx: index('goals_member_idx').on(t.memberId),
  }),
);

export const syncState = pgTable('sync_state', {
  repoId: integer('repo_id')
    .primaryKey()
    .references(() => repositories.id, { onDelete: 'cascade' }),
  lastCursor: text('last_cursor'),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  lastStatus: text('last_status'), // success | error | running
  lastError: text('last_error'),
});

// 推論型（指標算出・収集モジュールで利用）
export type Repository = typeof repositories.$inferSelect;
export type PullRequest = typeof pullRequests.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type ReviewComment = typeof reviewComments.$inferSelect;
export type Member = typeof members.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type TeamRepository = typeof teamRepositories.$inferSelect;
export type Goal = typeof goals.$inferSelect;
