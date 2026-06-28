# 開発用イメージ（Node 22。Next.js 16 は Node 20.9+ を要求するため 22 を採用）
FROM node:22-bookworm-slim

WORKDIR /app

# 依存だけ先にインストールしてレイヤーキャッシュを効かせる
COPY package.json package-lock.json ./
RUN npm ci

# ソースをコピー（開発時は docker-compose のボリュームで上書きされる）
COPY . .

EXPOSE 3000

CMD ["npm", "run", "dev"]
