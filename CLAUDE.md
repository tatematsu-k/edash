# edash — エンジニアリング・ダッシュボード

GitHub App から収集したPR/レビューデータを元に、エンジニアチームの健全性指標を可視化する内製ダッシュボード。

## プロダクト憲法（最重要・実装時に必ず守る）

- **目的は「人の評価」ではなく「プロセスの詰まり発見」**。監視カメラではなく、メンバーが自分で気づける「鏡」。
- **個人ランキングは作らない**。最小単位はチーム/全体集計、主役はトレンド（変化量）。
- **速度指標には必ず質指標を併置する**（Goodhart対策）。
- **数字は会話のきっかけ**。各パネルに解釈のガードレール注記を置く。

詳細な背景・調査は `docs/superpowers/specs/2026-06-28-edash-design.md` を参照。

## 技術スタック

- Next.js 15 (App Router) / TypeScript
- Drizzle ORM + postgres-js（ローカルDocker Postgres / 本番Neon、`DATABASE_URL`で切替）
- Vitest（指標算出は純粋関数でTDD）
- Recharts（グラフ）
- octokit: `@octokit/auth-app` + `@octokit/graphql`（GraphQL主軸）
- Tailwind CSS
- Docker Compose（app + postgres）/ Vercel Cron（定期収集）

技術選定の理由は `docs/decisions/2026-06-28-tech-stack.md`。

## ディレクトリ構成

- `app/` — Next.js App Router（ページ・API Route Handlers）
- `components/` — UIコンポーネント（パネル等）
- `lib/metrics/` — 指標算出（副作用なしの純粋関数 + テスト）
- `lib/github/` — GitHub収集（認証・GraphQL・収集→upsert）
- `db/` — Drizzleスキーマ・クライアント・マイグレーション・シード
- `docs/` — 設計書(specs)・計画(plans)・技術判断(decisions)・将来機能(future-features.md)

## 開発コマンド（Makefile）

- `make setup` — ビルド+DB起動+マイグレーション+シード（初回一発）
- `make dev` — 開発サーバ起動
- `make test` — テスト実行
- `make seed` — デモシード投入
- `make sync` — GitHubから実データ収集（要credentials）
- `make down` — コンテナ停止

## 実装ルール

- 指標算出ロジックは `lib/metrics/` に純粋関数として実装し、テストを先に書く（TDD）。
- 収集はupsertで冪等に。`sync_state`で中断・再開可能に。
- 技術的な判断で迷ったら推奨パターンを採用し、理由を `docs/decisions/` に追記する。
- コミットは意味のある単位で切る。
- YAGNIで外した機能は `docs/future-features.md` に候補として残す。

## やることリスト

`TODO.md` を参照。
