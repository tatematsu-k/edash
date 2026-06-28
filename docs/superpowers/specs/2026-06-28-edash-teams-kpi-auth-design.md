# edash 拡張設計書: 認証・チーム機能・KPI目標トラッキング

- 作成日: 2026-06-28
- ステータス: ドラフト（実装計画フェーズ前）
- 対象: 既存 edash への機能追加（認証 → チーム横断分析 → KPI目標）
- 関連: `docs/superpowers/specs/2026-06-28-edash-design.md`（MVP設計）

## 1. 背景と目的

既存 edash（リポジトリ単位/全体集計のダッシュボード）に、以下3つの機能を追加する。

1. **認証・認可**: 社内IDP(OneLogin)によるOIDC認証。role(管理者/一般)はアプリ側で管理。
2. **チーム機能**: 任意のチームを作成し、複数のrepo/userを紐付け、チームに属する複数リポジトリのPR/レビューを横断統合して集計する。
3. **KPI目標トラッキング**: 個人・チームの目標を設定し、「どれくらい上がっているか」（達成率・前期比・残距離）を可視化する。

依存順は **認証 → チーム → KPI目標**（個人目標は認証のrole/本人特定に依存、チーム目標はチーム機能に依存）。1つの設計書とし、実装は3フェーズに分ける。

### プロダクト憲法（維持）

- 目的は「人の評価」でなく「プロセスの詰まり発見」。**個人ランキングは作らない**。
- 最小単位はチーム集計、主役はトレンド。速度指標には必ず質指標を併置。数字は会話のきっかけ。
- 個人目標は「本人＋EM(管理者)のみ閲覧」「並べ替えランキングUIは作らない」「トレンド中心・非評価的コピー」で憲法と両立する（Swarmiaの privacy by default に準拠）。

## 2. フェーズ1: 認証・認可

### 方針: 認証=OneLogin / 認可(role)=アプリDB

認証（誰が社内の人か）はIDPに委ね、認可（誰が管理者か）はアプリで管理することで、ユーザー管理の一元化（入退社連動・MFA等）とアプリ固有のrole制御を両立する。

### 認証

- **Auth.js v5 (`next-auth@beta`)** の汎用OIDCプロバイダで OneLogin に接続（issuer URL指定）。
- Next.js 16 とのpeer-dep問題は `package.json` の `overrides` で next のバージョンを固定して回避する（`--force`は使わない）。
- セッションは **JWT**（DBにユーザー/セッションテーブルは作らない）。
- アクセス可能なのは「OneLoginでログインできる人（＝社内）」。GitHub Org判定・GitHubスコープは不要。

### 認可(role)はアプリDBで管理

- `members` テーブルを拡張:
  - `email` (text, unique, nullable) — OneLoginのemail claimと対応。
  - `role` (text, `'admin' | 'member'`, default `'member'`)。
  - `login` (GitHub login) は既存カラムを流用。
- ログイン時、`session.email` で `members` を引き role を解決し、JWT/sessionに `role` を載せる。**admin = EM**。
- **ブートストラップ**: 最初の管理者のみ環境変数 `EDASH_BOOTSTRAP_ADMIN_EMAIL` で1人指定。そのemailで初回ログインした際に、対応する members 行を作成/更新し `role='admin'` にする。以降は admin が `/members` で他メンバーの role を付与する。
- members に該当emailの行が無い場合: ログインは許可（社内ユーザー）し、role は `member` 既定として扱う。必要なら行を自動作成する。

### 名寄せ（個人目標用）

- 個人目標は「ログイン中の本人がどのGitHub loginか」を特定する必要がある。`session.email → members.email → members.login` で解決する。
- **名寄せ(email↔GitHub login)は `/members` 管理画面で admin が設定**（roleと同じ画面で一元管理）。
- 名寄せが未設定でも、チーム/全体集計・チーム目標は完全に動作する（影響は個人目標のみ）。

### 保護

- Next.js 16 では `middleware.ts` → `proxy.ts`（改名済み）。`proxy.ts` で未ログインを `/login` にリダイレクト（UX層）。
- セキュリティ境界は各ページ/Route Handler 冒頭の `auth()` 確認。`app/page.tsx`・`app/teams/*`・`app/members/*`・`app/goals/*`・`app/api/metrics/route.ts` を保護。
- 管理操作（`/members`, `/teams` の書き込み、他者個人目標の閲覧）は role=admin を要求。

### 環境変数（.env.example 追記）

```
# --- 認証 (Auth.js v5 / OneLogin OIDC) ---
AUTH_SECRET=                      # openssl rand -base64 32
AUTH_ONELOGIN_ISSUER=            # 例: https://<subdomain>.onelogin.com/oidc/2
AUTH_ONELOGIN_CLIENT_ID=
AUTH_ONELOGIN_CLIENT_SECRET=
AUTH_TRUST_HOST=true             # Docker/リバプロ背後
# 初期管理者(1名)。初回ログインでadmin昇格。以降は/membersで付与
EDASH_BOOTSTRAP_ADMIN_EMAIL=
```

既存の `GITHUB_APP_*`（データ収集用）はそのまま残す（OAuthとは別系統）。

### ファイル構成

- `auth.ts` — `NextAuth()` 設定本体。OneLogin OIDCプロバイダ、`jwt`/`session` コールバックで role 付与。`handlers/auth/signIn/signOut` をexport。
- `app/api/auth/[...nextauth]/route.ts` — `export const { GET, POST } = handlers`。
- `proxy.ts` — ルート保護 + matcher（`/login`・`/api/auth` 除外）。
- `app/login/page.tsx` — OneLoginサインインボタン。
- `lib/auth/roles.ts` — `resolveRole(email)` 等の純粋関数（email→role解決、ブートストラップ判定）。Vitestでテスト。
- `app/members/page.tsx` + `app/members/actions.ts` — admin用のメンバー管理（email↔login紐付け、role設定）。
- `db/schema.ts` — `members` に `email`/`role` 追加。

## 3. フェーズ2: チーム機能（横断集計 + 管理UI）

### データモデル

- 新テーブル `team_repositories`:
  - `teamId` (→ teams.id, onDelete cascade), `repoId` (→ repositories.id, onDelete cascade)
  - 複合主キー `[teamId, repoId]`、`repoId` 単独 index。
  - 既存 `team_memberships`(team↔member) と対称。1 repo が複数チームに属する多対多を許容。
- 既存 `teams` / `team_memberships` を利用（現状空）。
- **集計はrepo軸で統合**: チームに紐づく全repoのPRを横断集計する。これが要望「対象repoが分かれるのを統合」に対応。
- `team_memberships`(team↔user) は管理UI・メンバー表示・将来のauthor絞り込み用に保持。MVPの集計では使わない。author軸の絞り込み（チームメンバーが作者のPRだけ）は将来拡張とし、結合キーは `members.login` に統一しておく。

### 集計ロジック拡張

- `getDashboardData(repoId?)` を `getDashboardData(opts?: { repoId?: number; teamId?: number })` に変更。
- 優先順位: `teamId` 指定時はチーム優先 → なければ `repoId` → どちらも無ければ全体。
- `teamId` 指定時: `team_repositories` から対象 repoId 配列を解決 → `where(inArray(pullRequests.repoId, repoIds))` でPR取得。空配列なら空集計を返す。
- reviews/comments 取得（PR id の inArray）と `lib/metrics/*` 呼び出しは**変更不要**（純粋関数に渡す入力PR集合が変わるだけ）。
- `DashboardData` に `teams: { id; name; slug }[]` と `filterTeamId: number | null` を追加。

### 管理UI

- `/teams` — チーム一覧 + 新規作成フォーム（Server Component + Server Action `createTeam`）。
- `/teams/[id]` — チーム名編集・削除、repo紐付け（全repositoriesから選択）、user紐付け（全membersから選択）。
- Server Actions（`app/teams/actions.ts`）: `createTeam`/`updateTeam`/`deleteTeam`/`setTeamRepositories(teamId, repoIds[])`/`setTeamMembers(teamId, memberIds[])`。書き込み後 `revalidatePath`。
- 書き込み操作は role=admin を要求。`teams.slug` の重複はActionでエラー返却。

### ダッシュボードのフィルタUI

- 現在の `RepoFilter` を「全体 / チーム / リポジトリ」3種を1つの `<select>`（optgroup）で選ぶ形に拡張（`ScopeFilter` にリネーム）。
- value形式: `all` / `team:ID` / `repo:ID`。onChangeで `/`・`/?team=ID`・`/?repo=ID` に遷移。
- `?repo=` は後方互換維持、`?team=` を追加。`app/page.tsx`・`app/api/metrics/route.ts` で `team` を解釈。

### マイグレーション

- `db/schema.ts` に `team_repositories` 追加（既存テーブルは無変更=後方互換）。`drizzle-kit generate` → `db:migrate`。
- `db/seed.ts` にサンプルチーム（1チームに複数repo + 数名member）を追記し、空状態でも動作確認可能にする。

## 4. フェーズ3: KPI目標トラッキング

### 目標にできる指標

- **目標化可**: 初回レビュー時間(中央値) / PRサイズ(中央値 or 600+比率) / サイクルタイム(total中央値) / レビュアー集中度(HHI) / **PR数**。
- **PR数・レビュー有用性を目標にする場合は gaming 警告注記をUIに常設**（PR数目標は分割水増しを誘発＝Goodhart）。
- 速度系目標には質ガードレール指標(`guardrailMetricKey`、例: レビュー有用性)を同居表示し、憲法「速度＋質併置」をUIで強制する。
- 推奨運用: 同時アクティブ目標は1〜2個（UIで促す）。

### 目標値の表現

- **方向(direction, 必須)**: `increase`(バス係数向上=集中度低下を含む) / `decrease`(時間・サイズ短縮)。「数字が良くなる向き」を定義に内包。
- **目標値(targetValue, 任意)**: 設定時は達成率%を算出可能。未設定時は方向性目標として前期比のみ。
- **ベースライン(baselineValue, 自動)**: 目標作成時に前期(前四半期)の実測値を生データから算出して固定保存。
- 進捗の見せ方（併記）:
  - 達成率%（目標値あり時、方向対応でクランプ）
  - 前期比デルタ（常時、例「-18%」）
  - 目標までの距離（例「残り6時間」）
- 非評価的コピー（「目標まで残りX / 前期比 改善」）。pass/failの赤緑二値は避ける。

### 期間

- 主期間 = 四半期(`quarter`)。チェックインは月次トレンド。
- ベースラインは前四半期実測を自動取得・固定。期間終了時に `status` を `achieved`/`archived` に遷移。

### データモデル

- 新テーブル `goals`（1つで足りる。現在値・トレンドは既存純粋関数で都度算出するため収集処理の追加は不要）:
  - `id` (serial PK)
  - `scope` (`'team' | 'personal'`)
  - `teamId` (nullable, → teams.id) / `memberId` (nullable, → members.id) / `repoId` (nullable, → repositories.id)
  - `metricKey` (text enum; 許可リスト: `firstReviewLatencyMedianMs` / `cycleTimeTotalMedianMs` / `prSizeMedian` / `reviewerHhi` / `prCount`)
  - `direction` (`'increase' | 'decrease'`)
  - `targetValue` (numeric, nullable)
  - `unit` (text; `'ms' | 'count' | 'ratio' | 'index'`)
  - `baselineValue` (numeric) / `baselineCapturedAt` (timestamptz)
  - `periodType` (`'quarter' | 'month'`) / `periodStart` / `periodEnd` (timestamptz)
  - `guardrailMetricKey` (text, nullable)
  - `status` (`'active' | 'achieved' | 'archived'`)
  - `visibility` (`'shared' | 'private'`; personal は常に private)
  - `note` (text)
  - `createdBy` (text; 作成者email) / `createdAt`
- `goal_progress_snapshots` は当面不要（生データから再計算可能。後追いでcron月次スナップショットを追加可）。

### 個人目標と認可

- 個人目標(`scope='personal'`)は本人が設定・閲覧。本人特定は `session.email → members.email → members.login`。
- 閲覧範囲: **本人 ＋ admin(EM)**（1on1/育成用途）。並べ替えランキングUIは作らない。トレンド中心。
- 他者の個人目標を一覧化・ランキング化するコンポーネント/エンドポイントは作らない。admin閲覧も「特定メンバーの進捗をトレンドで見る」形に限定。

### UI

- `/goals` — 目標一覧（チーム目標=共有、個人目標=本人/admin）+ 作成フォーム。Server Component + Server Actions。
- 目標カード: 進捗バー(達成率%)、前期比デルタを大きく、`baseline→current→target` の3点、速度目標には質ガードレールバッジ同居、`note`表示。
- トレンド: Recharts `LineChart` に当該指標の月次/週次系列、`ReferenceLine` で目標値とベースラインを補助線表示（主役はトレンド線）。
- 現在値・トレンドは `lib/metrics` の既存純粋関数で算出。`metricKey → 算出関数` のマッピングを `lib/goals/` に置く。

### ファイル構成

- `db/schema.ts` — `goals` 追加。
- `lib/goals/metrics.ts` — `metricKey → 値算出`、達成率/前期比/残距離の純粋関数（Vitestでテスト）。
- `lib/goals/baseline.ts` — 前期実測の算出（純粋関数）。
- `app/goals/page.tsx` + `app/goals/actions.ts` — 目標CRUD UIとServer Actions。
- `components/goals/GoalCard.tsx` / `GoalTrendChart.tsx` — 表示コンポーネント。

## 5. エラーハンドリング

- 認証: Org/IDPエラーやemail未取得時は fail-closed（アクセス拒否側に倒す）。
- 管理操作: role=admin でなければ Server Action はエラーを返し、UIに表示。
- 目標: ベースライン算出時に対象データが空なら「データ不足」を明示し、達成率は出さず前期比のみ/未算出と表示。

## 6. テスト戦略

- `lib/auth/roles.ts`（email→role、ブートストラップ判定）、`lib/goals/metrics.ts`（達成率・前期比・残距離、方向対応、クランプ）、`lib/goals/baseline.ts` を純粋関数として Vitest でユニットテスト（TDD）。
- チーム集計は `getDashboardData` のteamId分岐を、既存の収集モジュールと同様にDBモック or 小規模実DBで検証。
- 既存66テストを壊さないこと（metrics層は無変更）。

## 7. 段階的拡張（このspec後）

- author軸の絞り込み（チームメンバーが作者のPRのみ）。login変更/botの名寄せ。
- 目標の月次スナップショット（`goal_progress_snapshots` + cron）。
- チーム×期間の比較ビュー。
- 設計書 `2026-06-28-edash-design.md` の `docs/future-features.md`（Webhook/LLM質評価/変更障害率・MTTR/サーベイ連携）。

## 8. スコープ外（YAGNI）

- IDPグループ連動のrole（roleはアプリ側で管理する方針のため）。
- 個人目標のチーム内ランキング・相互比較（憲法違反）。
- 目標の承認ワークフロー・通知。
