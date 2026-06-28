# edash 拡張 実装計画: 認証・チーム・KPI目標

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development または executing-plans。チェックボックス(`- [ ]`)で進捗管理。

**Goal:** edash に OneLogin認証＋アプリ側role管理、チーム横断集計、KPI目標トラッキングを追加する。

**Architecture:** 認証=OneLogin OIDC(Auth.js v5)/認可=アプリDB(members.role)。チームはteam_repositoriesでrepo軸統合し既存純粋関数で集計。KPI目標はgoalsテーブル＋既存metricsで現在値を都度算出。

**Tech Stack:** Next.js 16(App Router), React 19, TypeScript, Drizzle ORM + postgres-js, Auth.js v5(next-auth@beta), Vitest, Recharts。

## Global Constraints

- 個人ランキングを作らない。個人目標は本人＋admin(EM)のみ閲覧、トレンド中心、非評価的コピー。
- 速度系目標には質ガードレール指標を併置。PR数・レビュー有用性を目標化する場合はgaming警告注記を常設。
- 指標算出は純粋関数(TDD)。`lib/metrics/*` は無変更（入力PR集合を差し替えるだけ）。
- 接続先は `DATABASE_URL` 切替。認証はJWTセッション(DBユーザーテーブル不要)。
- 既存66テストを壊さない。`next build`(本番型/lint)を通す。
- コミットは意味のある単位。技術判断は推奨パターン＋`docs/decisions/`に理由記録。

---

## フェーズ1: 認証・認可（OneLogin OIDC + アプリ側role）

### Task 1-1: 依存導入とmembersスキーマ拡張
- Modify: `package.json`(next-auth@beta + overrides), `db/schema.ts`, `db/seed.ts`
- 内容:
  - `npm i next-auth@beta` → peer-dep問題が出たら `package.json` に `"overrides": { "next": "$next" }` 等で回避し再インストール。
  - `members` に `email text unique`(nullable), `role text not null default 'member'` を追加。
  - `drizzle-kit generate` → `db:migrate`。
  - seedのmembersに email と role(1人admin) を付与。
- Commit: `feat(auth): add email/role to members and install Auth.js`

### Task 1-2: role解決ロジック（TDD・純粋関数）
- Create: `lib/auth/roles.ts`, `lib/auth/roles.test.ts`
- 関数:
  - `isBootstrapAdmin(email: string, bootstrapEmail: string | undefined): boolean` — emailがブートストラップ管理者と一致(大文字小文字無視)。
  - `resolveRole(opts: { email: string; memberRole: string | null; bootstrapEmail?: string }): 'admin' | 'member'` — bootstrap一致なら'admin'、memberRoleが'admin'なら'admin'、それ以外'member'。
- テスト: bootstrap一致/不一致、memberRole='admin'、null、大文字小文字。
- Commit: `feat(auth): add role resolution pure functions with tests`

### Task 1-3: Auth.js設定とOIDCプロバイダ
- Create: `auth.ts`, `app/api/auth/[...nextauth]/route.ts`, `lib/auth/session.ts`(型補助)
- 内容:
  - `auth.ts`: `NextAuth({ session:{strategy:'jwt'}, trustHost:true, providers:[{ id:'onelogin', name:'OneLogin', type:'oidc', issuer:process.env.AUTH_ONELOGIN_ISSUER, clientId, clientSecret }], callbacks })`
  - `jwt` コールバック: 初回(`user`/`profile`あり)に `db` で email→members を引き、`resolveRole` で role決定、`token.role`/`token.email`/`token.login`(members.login) を載せる。membersに無ければ bootstrap判定し、必要なら行を作成(email,role)。
  - `session` コールバック: `session.user.role/email/login` を反映。
  - route: `export const { GET, POST } = handlers`。
- Commit: `feat(auth): configure Auth.js OneLogin OIDC provider with role`

### Task 1-4: ルート保護（proxy.ts）とログインページ
- Create: `proxy.ts`, `app/login/page.tsx`
- 内容:
  - `proxy.ts`: `export { auth as proxy } from '@/auth'` + `config.matcher`(`/`,`/teams/:path*`,`/members/:path*`,`/goals/:path*`,`/api/metrics`; `/login`,`/api/auth`除外)。未ログインは `/login` へ。
  - `app/login/page.tsx`: `signIn('onelogin')` ボタン。非メンバー/エラー時メッセージ。
  - 各保護ページ/APIの冒頭に `const session = await auth(); if(!session) redirect('/login')` を追加（`app/page.tsx`, `app/api/metrics/route.ts`）。
- Commit: `feat(auth): protect routes via proxy and add login page`

### Task 1-5: メンバー管理UI（admin専用、email↔login紐付け + role設定）
- Create: `app/members/page.tsx`, `app/members/actions.ts`, `components/members/MemberRow.tsx`
- 内容:
  - 一覧: members(login,email,role,name)。
  - Server Actions: `setMemberEmail(memberId,email)`, `setMemberRole(memberId,role)`。冒頭で `requireAdmin()`(session.role!=='admin'ならエラー)。`revalidatePath('/members')`。
  - `lib/auth/guard.ts`: `requireAdmin()` ヘルパ(`auth()`→role確認)。
- Commit: `feat(members): admin UI for email-login mapping and roles`

### Task 1-6: .env.example更新とADR
- Modify: `.env.example`, `docs/decisions/2026-06-28-tech-stack.md`(or new ADR)
- 内容: AUTH_SECRET/AUTH_ONELOGIN_ISSUER/CLIENT_ID/CLIENT_SECRET/AUTH_TRUST_HOST/EDASH_BOOTSTRAP_ADMIN_EMAIL を追記。Auth.js採用とNext16 overrides回避をADR記録。
- Commit: `docs: document auth env vars and Auth.js decision`

---

## フェーズ2: チーム横断機能

### Task 2-1: team_repositoriesスキーマ + seed
- Modify: `db/schema.ts`, `db/seed.ts`
- 内容:
  - `teamRepositories`(teamId FK, repoId FK, 複合PK, repoId index)。
  - `drizzle-kit generate` → migrate。
  - seedにサンプルチーム1つ(複数repo + 数名member紐付け)。
- Commit: `feat(db): add team_repositories and sample team seed`

### Task 2-2: getDashboardDataのチーム対応
- Modify: `lib/dashboard.ts`, `app/api/metrics/route.ts`, `app/page.tsx`
- Test: `lib/dashboard.test.ts`(新規、teamId→repoId解決の検証。DBは小規模実DB or モック)
- 内容:
  - `getDashboardData(opts?: { repoId?: number; teamId?: number })` に変更。teamId時 `team_repositories` から repoId配列解決→`inArray`。
  - `DashboardData` に `teams: {id;name;slug}[]`, `filterTeamId: number|null` 追加。
  - route/pageで `?team=` 解釈。
- Commit: `feat(dashboard): support team cross-repo aggregation`

### Task 2-3: フィルタUIの3種化
- Modify/Rename: `components/RepoFilter.tsx` → `components/ScopeFilter.tsx`
- 内容: optgroupで 全体/チーム/リポジトリ。value `all`/`team:ID`/`repo:ID`→遷移。`app/page.tsx`で利用更新。
- Commit: `feat(ui): scope filter for all/team/repo`

### Task 2-4: チーム管理UI
- Create: `app/teams/page.tsx`, `app/teams/[id]/page.tsx`, `app/teams/actions.ts`, `components/teams/RepoPicker.tsx`, `components/teams/MemberPicker.tsx`, `lib/teams.ts`
- 内容:
  - `/teams`: 一覧+作成(createTeam)。`/teams/[id]`: 名前編集/削除、repo紐付け(setTeamRepositories)、user紐付け(setTeamMembers)。
  - 全Actionで `requireAdmin()`、`revalidatePath`。slug重複エラー処理。
- Commit: `feat(teams): admin UI for team CRUD and repo/user linking`

---

## フェーズ3: KPI目標トラッキング

### Task 3-1: goalsスキーマ
- Modify: `db/schema.ts`
- 内容: `goals` テーブル(spec §4のカラム)。`drizzle-kit generate`→migrate。
- Commit: `feat(db): add goals table`

### Task 3-2: 目標進捗の算出ロジック（TDD・純粋関数）
- Create: `lib/goals/metrics.ts`, `lib/goals/metrics.test.ts`, `lib/goals/baseline.ts`, `lib/goals/baseline.test.ts`
- 関数:
  - `METRIC_KEYS` 定数とラベル。`computeMetricValue(metricKey, { prs, reviews, comments }): number` — metricKey→既存`lib/metrics`関数にディスパッチ(firstReviewLatencyMedianMs/cycleTimeTotalMedianMs/prSizeMedian/reviewerHhi/prCount)。
  - `achievementRatio(opts:{ baseline:number; current:number; target:number|null; direction:'increase'|'decrease' }): number|null` — 方向対応、0..1クランプ、targetなしnull。
  - `periodOverPeriodDelta(baseline:number, current:number): { abs:number; pct:number }`。
  - `distanceToTarget(current:number, target:number|null, direction): number|null`。
- テスト: 方向別達成率、target無し、baseline=current、増加/減少、クランプ、prSizeMedian算出。
- Commit: `feat(goals): goal progress computation with tests`

### Task 3-3: 目標CRUDとデータ取得層
- Create: `lib/goals/repo.ts`(goals CRUD + 対象PR集合の解決), `lib/goals/repo`関連
- 内容:
  - `listGoals({ scope, viewerLogin, isAdmin })` — team目標は全員、personal目標は本人(viewerLogin)＋admin。
  - `createGoal/updateGoal/deleteGoal`。作成時 `baseline.ts` で前四半期実測を算出し保存。
  - 対象PR集合: team→team_repositories、personal→memberのlogin(authorLogin)で絞り、repoId/period で期間フィルタ。
- Commit: `feat(goals): goal CRUD and target data resolution`

### Task 3-4: 目標UI（一覧・作成・カード・トレンド）
- Create: `app/goals/page.tsx`, `app/goals/actions.ts`, `components/goals/GoalCard.tsx`, `components/goals/GoalTrendChart.tsx`, `components/goals/GoalForm.tsx`
- 内容:
  - 一覧(team共有/personal本人+admin)、作成フォーム(metricKey選択、PR数選択時に警告注記表示)。
  - GoalCard: 達成率バー＋前期比デルタ＋baseline→current→target＋質ガードレールバッジ＋note。
  - GoalTrendChart: Recharts LineChart + ReferenceLine(目標/ベースライン)。
  - personal閲覧はsession解決(本人)＋admin。ランキングUIなし。
- Commit: `feat(goals): goals dashboard UI with progress and trends`

---

## フェーズ4: 統合確認

### Task 4-1: ビルド・テスト・ブラウザ確認
- 内容: `npm test`(全テスト緑)、`next build`(型/lint緑)、Dockerで起動しブラウザで(1)未ログイン→/login (2)チームフィルタ横断集計 (3)目標カード/トレンド を確認。問題は `fix:` で修正。
- 注記: OneLogin実認証はcredentials必要。動作確認は認証のリダイレクト挙動＋(認証バイパス用のdev配慮があれば)シードデータで実施。実IDP接続手順はREADMEに追記。
- Commit: 必要に応じ修正コミット + README更新。

---

## Self-Review

- **Spec coverage**: 認証(1-1〜1-6)/チーム(2-1〜2-4)/KPI目標(3-1〜3-4)/確認(4-1)で spec の全節をカバー。role=アプリ側(1-2,1-5)、名寄せ(1-5)、repo軸集計(2-2)、目標5指標+PR数警告(3-2,3-4)、個人目標本人+admin(3-3,3-4)を含む。
- **Placeholder scan**: 各タスクにファイル/関数/テスト観点を明記。env空欄は意図的。
- **Type consistency**: metricKey は spec の許可リスト(firstReviewLatencyMedianMs/cycleTimeTotalMedianMs/prSizeMedian/reviewerHhi/prCount)と一致。`resolveRole`/`requireAdmin`/`getDashboardData({repoId,teamId})` の名称は計画内で一貫。
- **既存影響**: `lib/metrics/*` 無変更。`getDashboardData` の呼び出し元(page/api)は同タスクで更新。
