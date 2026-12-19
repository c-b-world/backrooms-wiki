# Backrooms Wiki API（Cloudflare Workers + D1 + KV）

フロント（GitHub Pages）から呼ばれるAPIです。無料枠で完結します。

- 公開サイト: https://c-b-world.github.io/backrooms-wiki/
- API想定URL: https://backrooms-wiki-api.c-b-world.workers.dev
- 階層番号は **Level XXX-SS** 形式（例: Level 147-SS）。旧slug（level-147 等）は互換リダイレクトされます。

## セットアップ手順（デプロイ担当者向け）

前提: Cloudflareアカウントに `wrangler login` 済みであること。

### 1. D1データベース作成

```bash
cd worker
npx wrangler d1 create backrooms-wiki-db
```

出力された `database_id` を `wrangler.jsonc` の `REPLACE_WITH_D1_DATABASE_ID` と差し替える。

### 2. KV namespace作成（画像用）

```bash
npx wrangler kv namespace create IMAGES
```

出力された `id` を `wrangler.jsonc` の `REPLACE_WITH_KV_NAMESPACE_ID` と差し替える。
R2が使える場合は `r2_buckets` で binding 名 `IMAGES` にしてもよい（Worker側はKV/R2両対応）。

### 3. Google OAuthクライアント（作成済み）

- Google Cloudプロジェクト: `backrooms-wiki-518205`
- WebクライアントIDは `worker/wrangler.jsonc` の `vars.GOOGLE_CLIENT_ID` と
  リポジトリ直下 `config.js` の `googleClientId` に設定済み（公開情報）。
- 承認済みのJavaScript生成元: `https://c-b-world.github.io`
  （ローカル確認をする場合は `http://localhost:8000` 等を使うポートに合わせて追加する）
- OAuth同意画面は External / Testing で、テストユーザーに管理者本人のみ登録済み。
  **本番公開（誰でもログイン可）には、同意画面のブランディングにプライバシーポリシーURLの設定が必要**:
  - プライバシーポリシー: `https://c-b-world.github.io/backrooms-wiki/privacy.html`
  - 利用規約: `https://c-b-world.github.io/backrooms-wiki/terms.html`
  - ホームページ: `https://c-b-world.github.io/backrooms-wiki/`
  フロントをpushして上記URLが開けるようになったら、Google Cloud Console の
  「OAuth同意画面 → ブランディング」でURLを設定し、「アプリを公開」する。

### 4. 管理者セットアップコード（secret）

管理者は「保存してあるGoogleアカウントのみ」です。メールアドレスはコードにもリポジトリにも書きません。
初回だけ、セットアップコードを知っている本人がGoogleログイン後に管理者をclaimします。

```bash
# コードは十分に長くランダムな文字列にする。ハッシュだけをsecretに登録する。
printf '%s' 'ここにセットアップコード' | sha256sum   # 表示されたhexをコピー
npx wrangler secret put ADMIN_SETUP_CODE_HASH           # hexを貼り付ける
```

### 5. マイグレーションとシード投入

```bash
npm run db:migrate:remote
npm run db:seed:remote
```

シードは冪等です（何度実行しても重複しません）。既存3階層（147-SS / 365-SS / 100-SS）・実体・オブジェクト・探索ログが入ります。
注意: シードは既存ページを上書きしません。既に投入済みのDBでシード本文（Wikidot構文版）を反映したい場合は、
該当ページを編集画面で更新するか、対象ページを削除してからシードを再投入してください。
マイグレーションには `0002_ratings.sql`（`[[module Rate]]` 用 `page_ratings`）が含まれます。

### 6. デプロイ

```bash
npm run deploy
curl https://backrooms-wiki-api.c-b-world.workers.dev/api/health
curl https://backrooms-wiki-api.c-b-world.workers.dev/api/site
```

### 7. 初回管理者claim

1. サイトで「保存してあるGoogleアカウント」でログインする
2. 左ナビの「管理者セットアップ」からセットアップコードを入力する
3. そのアカウントが唯一の管理者になる。以後はclaim不可（コードが漏れても二度目は通らない）

claim後はセットアップコードを破棄してよい（secretを削除しても管理者は維持される）。

## API概要

- 公開: `GET /api/site` `/api/pages`（検索・種別/タグ/カテゴリ絞り込み・`sort=ss`）`/api/pages/:slug`
  `/api/pages/:slug/revisions` `/api/recent` `/api/comments?page=` `/api/users/:id`
  `/api/categories` `/api/tags` `/api/media` `/media/:name`（画像配信）
- 認証: `POST /api/auth/google`（GIS IDトークン）`/api/auth/logout` `GET /api/me` `POST /api/admin/claim`
- 編集: `POST /api/pages` `PUT /api/pages/:slug` `POST /api/pages/:slug/revert`
  `POST/DELETE /api/comments` `POST /api/reports` `GET/POST/DELETE /api/watchlist`
  `POST /api/media`（multipart、JPEG/PNG/WebP/GIF/AVIF、最大5MB、日次上限あり）
  `GET/POST/DELETE /api/pages/:slug/rating`（評価。POSTの `value` は `1` / `-1` / `0`=取消、1人1票）
- 管理: `GET /api/admin/stats|reports|users|pages|audit|media`
  `PUT /api/admin/reports/:id|users/:id|pages/:slug|settings`

セキュリティ: Google IDトークンはJWKSで署名・aud・iss・exp・email_verifiedを検証。
セッションはハッシュ保存・30日期限。書き込みは全て認可チェック、BAN・保護ページ・
レート制限・入力検証あり。CORSは `https://c-b-world.github.io` と localhost のみ。

## テスト

```bash
npm test   # node --test（D1はnode:sqlite、KVはMapで代替）
```
