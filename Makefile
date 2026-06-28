.PHONY: setup dev up down build migrate seed sync test lint logs psql clean reset

# 初回一発セットアップ: .env用意 → ビルド → DB起動 → マイグレーション → シード → アプリ起動
setup: .env build up-db migrate seed
	@echo ""
	@echo "✅ セットアップ完了。'make dev' で起動し http://localhost:3000 を開いてください。"

.env:
	@cp .env.example .env
	@echo "📝 .env を .env.example から作成しました。"

# 依存込みでイメージをビルド
build:
	docker compose build

# DBのみ起動して healthy を待つ
up-db:
	docker compose up -d db
	@echo "⏳ Postgres の起動を待機中..."
	@until docker compose exec -T db pg_isready -U edash >/dev/null 2>&1; do sleep 1; done
	@echo "✅ Postgres 準備完了。"

# アプリ＋DBを起動（フォアグラウンド）
dev: up-db
	docker compose up app

# 全サービスをバックグラウンド起動
up:
	docker compose up -d

# 停止
down:
	docker compose down

# マイグレーション適用
migrate: up-db
	docker compose run --rm app npm run db:migrate

# デモ用シードデータ投入
seed: up-db
	docker compose run --rm app npm run db:seed

# GitHubから実データ収集（要 .env の GITHUB_* 設定）
sync: up-db
	docker compose run --rm app npm run sync

# テスト実行（指標算出の純粋関数。DB不要）
test:
	docker compose run --rm app npm test

# lint
lint:
	docker compose run --rm app npm run lint

# ログ表示
logs:
	docker compose logs -f app

# psql接続
psql:
	docker compose exec db psql -U edash -d edash

# コンテナとボリュームを削除（DBデータも消える）
clean:
	docker compose down -v

# DBを作り直して再シード
reset: clean up-db migrate seed
	@echo "✅ DBをリセットしました。"
