# edash — エンジニアリング・ダッシュボード

GitHub App から収集した PR / レビューデータを元に、エンジニアチームの健全性指標を可視化する内製ダッシュボード。

可視化する指標（MVP）:

- **スループット**: PR 作成数のトレンド
- **フロー**: PR サイクルタイム（コーディング→レビュー待ち→レビュー中→マージのステージ分解、中央値と P90）、初回レビューまでの時間
- **質**: レビュー有用性スコア（ルールベース近似）、PR サイズ分布
- **協働**: レビュー負荷の偏り（バス係数）

追加機能:

- **チーム横断分析**: 任意のチームを作成し複数repo/userを紐付け、チームに属する複数リポジトリのPR/レビューを統合集計（フィルタで 全体/チーム/リポジトリ を切替）。
- **KPI目標**: 個人・チームの目標を設定し、達成率・前期比・残距離を可視化（個人目標は本人とEMのみ閲覧、ランキングなし）。
- **認証**: OneLogin(OIDC)でログイン、roleはアプリ側(`members.role`)で管理。

> このダッシュボードは「人を評価する道具」ではなく「プロセスの詰まりを見つける鏡」です。個人ランキングは作らず、チーム集計・トレンドを主役にしています。詳細は `docs/superpowers/specs/2026-06-28-edash-design.md` と `docs/superpowers/specs/2026-06-28-edash-teams-kpi-auth-design.md`。

## 必要なもの

- Docker / Docker Compose（v2）
- ローカルで Node を直接使う場合は Node 20.9 以上（Next.js 16 の要件）。**基本は Docker で動かすため Node のローカル導入は不要**です。

## クイックスタート（一発セットアップ）

```bash
make setup   # .env作成 → イメージビルド → DB起動 → マイグレーション → デモシード投入
make dev     # アプリ起動
```

起動後、ブラウザで http://localhost:3000 を開くとダッシュボードが表示されます（デモシードデータ）。

## 主なコマンド（Makefile）

| コマンド | 説明 |
| --- | --- |
| `make setup` | 初回一発セットアップ（.env / build / DB / migrate / seed） |
| `make dev` | アプリ + DB を起動（http://localhost:3000） |
| `make test` | テスト実行（指標算出の純粋関数。DB不要） |
| `make migrate` | マイグレーション適用 |
| `make seed` | デモ用シードデータ投入 |
| `make sync` | GitHub から実データ収集（要 GitHub App credentials） |
| `make reset` | DB を作り直して再シード |
| `make psql` | DB に psql 接続 |
| `make down` | コンテナ停止 |
| `make clean` | コンテナ + ボリューム削除（DBデータも消える） |

## 実データ収集（GitHub App 連携）

デモではなく実際の GitHub データを取り込むには GitHub App の認証情報が必要です。

1. GitHub App を作成（read-only 権限: **Repository → Metadata: Read**, **Pull requests: Read**。チームマッピングを使う場合は **Organization → Members: Read**）。
2. 対象 Org に App をインストールし、Installation ID を控える。
3. `.env` に以下を設定する（`.env.example` 参照）:

   ```env
   GITHUB_APP_ID=...
   GITHUB_APP_PRIVATE_KEY=...   # PEM の改行を \n に置換した1行
   GITHUB_INSTALLATION_ID=...
   GITHUB_REPOS=my-org/repo-a,my-org/repo-b
   ```

4. 収集を実行:

   ```bash
   make sync
   ```

収集は Cron ポーリング方式（初回は期間分割でバックフィル、以降は `updatedAt` 差分同期）です。Webhook によるリアルタイム収集は将来拡張（`docs/future-features.md`）。

## 認証（OneLogin OIDC + アプリ側role）

本番では OneLogin でログインします。role（admin/member）は IDP ではなくアプリDB(`members.role`)で管理します。

1. OneLogin で OIDC アプリを作成し、callback URL に `<APP_URL>/api/auth/callback/onelogin` を登録。
2. `.env` を設定:

   ```env
   AUTH_SECRET=...                 # openssl rand -base64 32
   AUTH_ONELOGIN_ISSUER=https://<subdomain>.onelogin.com/oidc/2
   AUTH_ONELOGIN_CLIENT_ID=...
   AUTH_ONELOGIN_CLIENT_SECRET=...
   AUTH_TRUST_HOST=true
   EDASH_BOOTSTRAP_ADMIN_EMAIL=you@example.com   # 初回ログインでadmin昇格
   ```

3. 管理者は `/members` で「IDPのemail ↔ GitHub login」の名寄せ（個人目標の本人特定に必要）と role を設定します。

### ローカル開発（IDPなしで動かす）

OneLogin の credentials が無い間は、`.env` に以下を設定すると認証をバイパスしてダミー管理者で全機能を確認できます（**本番では絶対に有効化しない**）:

```env
AUTH_DEV_BYPASS=true
EDASH_BOOTSTRAP_ADMIN_EMAIL=alice@example.com   # seedの管理者
```

## チーム管理・目標

- `/teams`（admin）: チーム作成、repo/userの紐付け。
- `/members`（admin）: email↔login名寄せ、role設定。
- `/goals`: チーム目標（共有）と個人目標（本人+EM）の作成・進捗確認。

## アーキテクチャ

```
GitHub GraphQL (octokit) → 収集(lib/github) → Postgres(正規化) → 指標算出(lib/metrics) → API(app/api) → ダッシュボード(app)
```

- `lib/metrics/` — 副作用のない純粋関数（TDD、`make test`）
- `lib/github/` — GitHub App 認証・GraphQL・収集→upsert
- `db/` — Drizzle スキーマ / マイグレーション / シード
- `app/` — ダッシュボード UI と集計 API

## 本番デプロイ（Vercel）

- DB は Neon Postgres（Vercel Marketplace）。`DATABASE_URL` を Vercel の環境変数に設定。
- 定期収集は Vercel Cron で `make sync` 相当のエンドポイントを叩く構成を想定（MVP後に整備）。

## ドキュメント

- 設計書: `docs/superpowers/specs/2026-06-28-edash-design.md`
- 実装計画: `docs/superpowers/plans/2026-06-28-edash-mvp.md`
- 技術選定(ADR): `docs/decisions/2026-06-28-tech-stack.md`
- 将来機能候補: `docs/future-features.md`
