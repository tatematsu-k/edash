# 技術選定メモ (ADR) — 2026-06-28

設計書で確定したスタック（Next.js + Postgres on Vercel）を、具体的なライブラリ・ツールまで落とし込む際の判断をメモする。原則「推奨パターン」を採用し、迷った場合はこのファイルに理由を残す。

## 1. フレームワーク: Next.js 15 (App Router)

- 採用理由: 設計書で確定。フロントとAPI(Route Handlers)を一体化でき、Vercel Cron / Functions をそのまま使える。
- 代替案: フロント/バックエンド分離、Rails。→ MVP最速と将来チーム展開の両立から不採用（設計書参照）。

## 2. 言語: TypeScript

- 採用理由: 型安全。指標算出ロジックの正確性をテストと型で守る。

## 3. ORM: Drizzle ORM + postgres-js ドライバ

- 採用理由:
  - 型安全で軽量、SQLに近く集計クエリを書きやすい（本プロジェクトは集計が主役）。
  - `postgres-js` ドライバはローカルPostgresとNeonの両方で動く。Neonのserverlessドライバへ後から差し替えも容易。
  - マイグレーション生成(`drizzle-kit`)が付属。
- 代替案: Prisma。→ ランタイムが重く、生SQL寄りの集計を書きづらい場面がある。Drizzleの方が本用途に合う。

## 4. テスト: Vitest

- 採用理由: Vite/TS環境で高速。指標算出の純粋関数のユニットテストに最適。ESM/TS設定が容易。
- 代替案: Jest。→ TS/ESM設定の手間が多く、Vitestの方が軽い。
- バージョン: **v3系にピン留め**。Vitest v4はrolldown依存で `node:util` の `styleText`（Node 20.12+）を要求し、開発機のNode 20.4で起動できなかった。v3はNode 20.4でも動き、Docker(Node 22)でも問題ない。Node更新後にv4へ上げてよい。

## 5. スタイリング: Tailwind CSS

- 採用理由: Next.js標準オプション。ダッシュボードUIを素早く組める。
- 補足: コンポーネントは最初は素のReact + Tailwindで開始。必要に応じshadcn/uiを後入れ可能（YAGNIで今は入れない）。

## 6. グラフ: Recharts

- 採用理由: Reactネイティブで宣言的、トレンド線・ヒストグラム・積み上げ（ステージ分解）に十分。
- 代替案: visx, Chart.js。→ Rechartsが学習コスト/表現力のバランスで最適。

## 7. GitHubアクセス: octokit (@octokit/auth-app + graphql)

- 採用理由:
  - `@octokit/auth-app` がGitHub AppのJWT→Installation Token発行を標準サポート。
  - GraphQL主軸の方針（設計書6章）に `@octokit/graphql` が合う。
- レート制限制御は `rateLimit` フィールドをクエリに含めて自前で実装する。

## 8. パッケージマネージャ: npm

- 採用理由: Dockerイメージでの再現性とシンプルさ。lockfileが標準。
- 代替案: pnpm。→ 速いが、個人ツールMVPではnpmの素直さを優先。後から移行可能。

## 9. ローカル環境: Docker Compose（app + postgres）

- 採用理由: ユーザー要件「Dockerfile + Makefileで一発構築」。Postgresをコンテナで立て、Neon相当のローカルDBとして使う。
- 本番(Vercel)ではNeon Postgresに接続。接続先は `DATABASE_URL` で切替。

## 10. 認証: Auth.js v5 (next-auth@beta) + OneLogin OIDC

- 採用理由: Next.js 16 App Router と親和。汎用OIDCプロバイダで OneLogin に接続できる。JWTセッションでDBユーザーテーブル不要。
- 認可(role)は IDP グループに依存せず**アプリDB(`members.role`)で管理**する方針（ユーザー要望）。`session.email → members` で role 解決。初期adminは `EDASH_BOOTSTRAP_ADMIN_EMAIL`。
- peer-dep: 今回の環境では `next-auth@beta` が next16 で警告なく入った（overrides不要だった）。将来エラーが出たら `overrides` で対応する。
- 開発バイパス: IDP credentials なしでブラウザ確認するため `AUTH_DEV_BYPASS=true` でダミー管理者セッションを返す seam を `lib/auth/guard.ts` に用意。本番では無効必須。
- 名寄せ: 個人目標の本人特定に「IDP email ↔ GitHub login」が必要。`/members` でadminが手動マッピング（roleと同じ画面で一元管理）。

## 11. 動作確認方針

- 実GitHub認証にはユーザーのGitHub App credentialsが必要。MVPの動作確認は **デモ用シードデータ** をDBへ投入し、ダッシュボードがブラウザで正しく描画されることをゴールとする。
- 実収集の手順はREADMEに記載し、credentials投入後に `make sync` 等で実行できるようにする。
