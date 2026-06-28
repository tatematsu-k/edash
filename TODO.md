# TODO — edash MVP

実装計画: `docs/superpowers/plans/2026-06-28-edash-mvp.md`

## フェーズ0: プロジェクト基盤
- [x] Next.jsスキャフォールド（App Router/TS/Tailwind/ESLint）+ Vitest導入
- [x] Docker / docker-compose（app + postgres）/ Makefile / README / .env.example
- [x] DBスキーマ（Drizzle）とマイグレーション

## フェーズ1: 独立モジュール（並列）
- [x] 指標算出ロジック（lib/metrics）をTDDで実装（45テスト）
- [x] GitHub収集モジュール（lib/github）をモックテスト付きで実装（20テスト）

## フェーズ2: 統合
- [x] 集計API（app/api/metrics）
- [x] ダッシュボードUI（4パネル + ガードレール注記）
- [x] デモ用シードデータ（db/seed.ts）
- [x] ブラウザで動作確認（4パネル描画・期間切替）

## 完了の定義
- [x] `make setup` 一発でローカル環境が立ち上がる
- [x] ブラウザでダッシュボードが表示され、シードデータで4パネルが描画される
- [x] 指標算出のユニットテストがpassする（全66テスト）
- [x] 実GitHub収集の手順がREADMEに記載されている
- [x] `next build`（本番ビルド・型・lint）が通る

## 拡張: 認証・チーム・KPI目標（計画: docs/superpowers/plans/2026-06-28-edash-teams-kpi-auth.md）
### フェーズ1: 認証・認可（OneLogin OIDC + アプリ側role）
- [x] 依存導入 + members.email/role 追加
- [x] role解決ロジック（TDD）
- [x] Auth.js OneLogin OIDC設定
- [x] proxy.ts保護 + ログインページ
- [x] メンバー管理UI（email↔login紐付け + role）
- [x] .env.example更新 + ADR
### フェーズ2: チーム横断機能
- [x] team_repositories + seed
- [x] getDashboardDataのチーム対応
- [x] フィルタUI 3種化
- [x] チーム管理UI
### フェーズ3: KPI目標
- [x] goalsスキーマ
- [x] 目標進捗算出ロジック（TDD）
- [x] 目標CRUD + データ解決層
- [x] 目標UI（カード・トレンド）
### フェーズ4: 統合確認
- [x] ビルド・テスト・ブラウザ確認

## MVP完了後の次の一手（候補）
- [ ] 実GitHub App credentials で `make sync` を実行し実データで検証
- [ ] Vercelデプロイ（Neon Postgres接続、Cron設定）
- [ ] 将来機能（`docs/future-features.md`）: Webhook / LLM質評価 / 変更障害率・MTTR / サーベイ連携 / マルチOrg / チームマッピング本格運用
