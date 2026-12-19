# BACKROOMS WIKI — オリジナル階層記録

オリジナルBackrooms階層を記録するための、非公式ファンWikiサイトです。
このWikiの階層は **Level XXX-SS** 形式のSS系階層として記録されます。

公開サイト: https://c-b-world.github.io/backrooms-wiki/

## 現在の階層

- Level 100-SS「降水確率100％のホーム」
- Level 147-SS「放送終了後の待合室」
- Level 365-SS「体温の廊下」

（旧URLの level-147 / level-365 / level-hitoame も互換で開けます）

## 構成

- フロント: GitHub Pages の静的サイト（`index.html` / `app.js` / `styles.css` / `wiki-syntax.js` / `seed-data.js` / `config.js`）
- バックエンド: Cloudflare Workers + D1 + KV（`worker/`、無料枠）
  - Googleログイン、記事編集・履歴・差し戻し、コメント（トーク）、通報、ウォッチリスト、ページ評価（Rate）
  - 画像アップロード（KV保存、`/media/:name` 配信）とメディアライブラリ
  - 管理ダッシュボード（統計・通報キュー・ユーザー/ページ/メディア管理・サイト設定・監査ログ）
  - 管理者は初回claimしたGoogleアカウント1名のみ（詳細は `worker/README.md`）
- Google OAuthクライアントIDは設定済み（プロジェクト `backrooms-wiki-518205`、承認済み生成元 `https://c-b-world.github.io`）。同意画面が本番公開されるまではテストユーザーのみログインできます。
- API未接続時はシード記事の閲覧にフォールバックします。
- プライバシーポリシー／利用規約は静的ファイル `privacy.html` / `terms.html`（Google同意画面の本番公開用）も用意しています。

## Wiki構文（Wikidot再現）

本文はWikidotの構文を再現した専用構文で書きます（サイト内の「構文ヘルプ」#/syntax に実例付きリファレンスがあります）。

- 見出し: `+ 概要` 〜 `++++++`、目次: `[[toc]]` `[[f>toc]]`
- 装飾: `**太字**` `//斜体//` `__下線__` `--取消--` `{{等幅}}` `^^上付き^^` `,,下付き,,` `##red|赤文字##` `[[size 120%]]…[[/size]]` `[[span style="…"]]…[[/span]]`（styleは安全なもののみ）
- リンク: `[[[147-SS|表示名]]]` `[[[category:ページ]]]` `[[[ページ#アンカー|表示]]]` `[https://… 外部]` `[*https://… 新規タブ]` URL自動リンク
- 画像: `[[image ファイル名 width="300px" alt="…"]]`（配置 `[[=image` `[[<image` `[[>image` `[[f<image` `[[f>image`）、`[[gallery]]…[[/gallery]]`
- コンポーネント: `[[include component:image-block |name=ファイル名 |caption=… |width=300px |align=right]]`、`component:warning`、`component:level-class`
- 取り込み: `[[include ページ名 変数=値]]` + `{$変数}` 置換（深さ制限・循環検出あり）
- 折りたたみ・タブ・脚注・参考文献: `[[collapsible show="+ 開く" hide="- 閉じる"]]…[[/collapsible]]`、`[[tabview]] [[tab 題名]]…[[/tab]] [[/tabview]]`、`[[footnote]]…[[/footnote]]` + `[[footnoteblock]]`、`[[bibliography]]` + `((bibcite label))`
- 表: `||~ 見出し || セル ||`（`||||` で列結合）、`[[table]] [[row]] [[cell]]…[[/cell]] [[/row]] [[/table]]`
- 配置・div・コード・数式: `[[<]] [[>]] [[=]] [[==]]`、`[[div class="…"]]…[[/div]]`、`~~~~`、`[[code type="javascript"]]…[[/code]]`、`[[math]]…[[/math]]` `[[$ … $]]`
- その他: `[[user 名前]]`、`[[file ファイル名 | 表示]]`、`[[button edit]]`、`[[iftags +タグ -タグ]]…[[/iftags]]`、リテラル `@@…@@`、コメント `[!-- … --]`
- モジュール: `[[module Rate]]`（評価。1人1票・変更・取消可）、`[[module ListPages category="level" tags="…" limit="10" order="…"]]`
- セキュリティのため `[[iframe]]` `[[embed]]` `[[html]]` 等の任意HTML/スクリプト埋め込みは実装していません（プレーン表示）。
- 旧構文（`[[ファイル:…]]`、`[[147-SS]]`、`{{警告|…}}`、`== 見出し ==`、MediaWiki風の太字・斜体、Markdown風）も後方互換で使えますが、標準はWikidot構文です。

画像は編集画面からアップロードできます（JPEG/PNG/WebP/GIF/AVIF、最大5MB、SVG不可）。
アップロード後は image-block 構文が自動挿入されます。EXIF等のメタデータは再エンコードで落とせます。

## 開発・デプロイ

バックエンドのセットアップ（D1/KV作成、Google OAuth、secret、マイグレーション、
シード投入、初回管理者claim）は [`worker/README.md`](worker/README.md) を参照してください。
フロントの設定は `config.js`（APIベースURLとGoogleクライアントID）です。

テスト: `cd worker && npm test`

## 注意

既存のBackrooms Wikiの文章・画像は使用していません。掲載されている階層・実体・記録はすべてオリジナルです。
