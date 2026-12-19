import { test } from "node:test";
import assert from "node:assert/strict";
import { renderWiki, sanitizeStyle, sanitizeClass } from "../../wiki-syntax.js";

const pages = [
  { slug: "level-147-ss", title: "放送終了後の待合室", type: "level", tags: ["待合室", "放送"],
    categories: ["階層"], summary: "1時47分の待合室", updatedAt: "2026-12-19",
    structured: { designation: "Level 147-SS" }, ratingScore: 5,
    body: "+ 取り込み見出し\n取り込まれた本文。{$who|名無し}向け。" },
  { slug: "level-365-ss", title: "体温の廊下", type: "level", tags: ["廊下"],
    categories: ["階層"], summary: "36.5℃の廊下", updatedAt: "2026-12-18",
    structured: { designation: "Level 365-SS" }, ratingScore: 2, body: "廊下の本文" },
  { slug: "entity-x", title: "実体X", type: "entity", tags: [], categories: ["実体"],
    summary: "", updatedAt: "2026-12-17", structured: {}, body: "" },
];
const opts = {
  resolvePage: (t) => ({ "147-SS": "level-147-ss", "365-SS": "level-365-ss" }[t] || null),
  mediaUrl: (name) => "/media/" + encodeURIComponent(name),
  pages,
  currentPage: pages[0],
  rating: { score: 3, count: 5, myVote: 1 },
  getPage: (t) => pages.find((p) => p.slug === t) || null,
  resolveUser: (name) => (name === "管理者" ? { id: 1, name, avatar: "https://example.com/a.png" } : null),
};
const r = (src, o = opts) => renderWiki(src, o);

test("見出し + 〜 ++++++ と目次 [[toc]]", () => {
  const html = r("[[toc]]\n+ 概要\n本文\n++ 性質\n本文\n++++++ 深い見出し");
  assert.match(html, /<nav class="wiki-toc"/);
  assert.match(html, /href="#toc0">概要<\/a>/);
  assert.match(html, /<h2 id="toc0">概要<\/h2>/);
  assert.match(html, /<h3 id="toc1">性質<\/h3>/);
  assert.match(html, /<h6 id="toc2">深い見出し<\/h6>/);
  assert.match(r("[[f>toc]]\n+ 概要"), /wiki-toc float-right/);
  assert.match(r("[[f<toc]]\n+ 概要"), /wiki-toc float-left/);
});

test("インライン装飾", () => {
  const html = r("**太字** //斜体// __下線__ --取消-- {{等幅}} ^^上^^ ,,下,, ##red|赤## ##0000ff|青## [[size 120%]]大[[/size]]");
  assert.match(html, /<strong>太字<\/strong>/);
  assert.match(html, /<em>斜体<\/em>/);
  assert.match(html, /<u>下線<\/u>/);
  assert.match(html, /<s>取消<\/s>/);
  assert.match(html, /<tt class="mono">等幅<\/tt>/);
  assert.match(html, /<sup>上<\/sup>/);
  assert.match(html, /<sub>下<\/sub>/);
  assert.match(html, /style="color:red">赤<\/span>/);
  assert.match(html, /style="color:#0000ff">青<\/span>/);
  assert.match(html, /font-size:120%">大<\/span>/);
});

test("span の style サニタイズ", () => {
  const html = r('[[span style="color:red;position:fixed;background:url(javascript:alert(1));font-weight:bold"]]文字[[/span]]');
  assert.match(html, /color:red/);
  assert.match(html, /font-weight:bold/);
  assert.doesNotMatch(html, /position/);
  assert.doesNotMatch(html, /url\(/);
  assert.doesNotMatch(html, /javascript:/);
  assert.equal(sanitizeStyle("width:expression(alert(1))"), "");
  assert.equal(sanitizeClass('ok bad"onclick="x'), "ok");
});

test("リテラル @@...@@ とコメント [!-- --]", () => {
  const html = r("@@**そのまま**@@ と [!-- 見えない --]見える");
  assert.match(html, /\*\*そのまま\*\*/);
  assert.doesNotMatch(html, /見えない/);
  assert.match(html, /見える/);
});

test("段落・改行・水平線・引用・リスト・定義リスト", () => {
  const html = r("一段落目\n続き_\n改行後\n\n----\n> 引用\n>> ネスト引用\n* 一つ\n * 子\n* 二つ\n# 一番\n# 二番\n: 用語 : 定義文");
  assert.match(html, /<p>一段落目 続き<br>改行後<\/p>/);
  assert.match(html, /<hr>/);
  assert.match(html, /<blockquote class="wiki-blockquote"><p>引用<\/p><blockquote/);
  assert.match(html, /<ul><li>一つ<ul><li>子<\/li><\/ul><\/li><li>二つ<\/li><\/ul>/);
  assert.match(html, /<ol><li>一番<\/li><li>二番<\/li><\/ol>/);
  assert.match(html, /<dl><dt>用語<\/dt><dd>定義文<\/dd><\/dl>/);
});

test("リンク: 内部・カテゴリ・アンカー・外部・新規タブ・自動", () => {
  const html = r("[[[147-SS]]] [[[147-SS|待合室]]] [[[level:level-365-ss|廊下]]] [[[365-SS#toc0|アンカー]]] [[[存在しないページ]]] [https://example.com 外部] [*https://example.com 新規] https://example.com/auto");
  assert.match(html, /href="#\/wiki\/level-147-ss">147-SS<\/a>/);
  assert.match(html, /href="#\/wiki\/level-147-ss">待合室<\/a>/);
  assert.match(html, /href="#\/wiki\/level-365-ss">廊下<\/a>/);
  assert.match(html, /href="#\/wiki\/level-365-ss\?anchor=toc0">アンカー<\/a>/);
  assert.match(html, /class="redlink"/);
  assert.match(html, /href="https:\/\/example\.com"[^>]*>外部<\/a>/);
  assert.match(html, /target="_blank"[^>]*>新規<\/a>/);
  assert.match(html, /href="https:\/\/example\.com\/auto"/);
  const anchor = r("[[# 印]]場所 [#印 飛ぶ]");
  assert.match(anchor, /id="印"/);
  assert.match(anchor, /href="#印">飛ぶ<\/a>/);
});

test("画像 [[image]] と配置バリアント・外部URL", () => {
  assert.match(r('[[image 待合室.jpg width="300px" alt="写真"]]'),
    /<img src="\/media\/%E5%BE%85%E5%90%88%E5%AE%A4\.jpg" alt="写真"[^>]*style="width:300px"/);
  assert.match(r("[[=image a.jpg]]"), /wiki-image align-center/);
  assert.match(r("[[<image a.jpg]]"), /wiki-image align-left/);
  assert.match(r("[[>image a.jpg]]"), /wiki-image align-right/);
  assert.match(r("[[f<image a.jpg]]"), /align-float-left/);
  assert.match(r("[[f>image a.jpg]]"), /align-float-right/);
  assert.match(r('[[image https://example.com/x.jpg width="100px" link="https://example.com"]]'),
    /<a href="https:\/\/example\.com"[^>]*><img src="https:\/\/example\.com\/x\.jpg"/);
  assert.doesNotMatch(r("[[image javascript:alert(1)]]"), /src="javascript:/);
});

test("ギャラリー [[gallery]]", () => {
  const html = r('[[gallery size="small"]]\n: a.jpg alt="写真A"\n: b.jpg alt="写真B"\n[[/gallery]]');
  assert.match(html, /wiki-gallery gallery-small/);
  assert.match(html, /src="\/media\/a\.jpg" alt="写真A"/);
  assert.match(html, /<figcaption>写真B<\/figcaption>/);
});

test("image-block / warning / level-class コンポーネント", () => {
  const img = r("[[include component:image-block |name=待合室.jpg |caption=説明 **太字** |width=300px |align=right]]");
  assert.match(img, /image-block align-right" style="width:300px"/);
  assert.match(img, /<figcaption>説明 <strong>太字<\/strong><\/figcaption>/);
  const warn = r("[[include component:warning |title=⚠ 警告 |body=立つな]]");
  assert.match(warn, /notice wiki-warning/);
  assert.match(warn, /<b>⚠ 警告<\/b>/);
  const lc = r("[[include component:level-class |class=Class 2 |safety=不安定 |entities=あり]]");
  assert.match(lc, /level-class/);
  assert.match(lc, /<th>生存難易度<\/th><td>Class 2<\/td>/);
  assert.match(lc, /<th>安全性<\/th><td>不安定<\/td>/);
});

test("include 他ページ + {$var} 置換 + 循環検出", () => {
  const html = r("[[include level-365-ss]]");
  assert.match(html, /廊下の本文/);
  const withVar = r("[[include level-147-ss who=画面前]]", { ...opts, currentPage: pages[1] });
  assert.match(withVar, /取り込まれた本文。画面前向け。/);
  const withDefault = r("[[include level-147-ss]]", { ...opts, currentPage: pages[1] });
  assert.match(withDefault, /名無し向け/);
  const cycle = r("[[include level-147-ss]]");
  assert.match(cycle, /include循環/);
  assert.match(r("[[include 存在しないページ]]"), /redlink/);
  assert.match(r("[[include component:unknown-thing]]"), /include-unknown/);
});

test("collapsible / tabview", () => {
  const col = r('[[collapsible show="+ 開く" hide="- 閉じる"]]\n秘密\n[[/collapsible]]');
  assert.match(col, /<details class="wiki-collapse wikidot-collapsible">/);
  assert.match(col, /collapse-show">\+ 開く<\/span>/);
  assert.match(col, /collapse-hide">- 閉じる<\/span>/);
  assert.match(col, /秘密/);
  assert.match(r("[[collapsible]]\n中身\n[[/collapsible]]"), /\+ 開く/);
  const tab = r("[[tabview]]\n[[tab 入口]]\n入口の説明\n[[/tab]]\n[[tab 出口]]\n出口の説明\n[[/tab]]\n[[/tabview]]");
  assert.match(tab, /data-tabview/);
  assert.match(tab, /tab-btn active" data-tab-target="tabview-1-0"/);
  assert.match(tab, /tab-panel active" id="tabview-1-0"[^>]*><p>入口の説明<\/p>/);
  assert.match(tab, /tab-panel" id="tabview-1-1"[^>]*><p>出口の説明<\/p>/);
});

test("footnote / footnoteblock / bibliography / bibcite", () => {
  const html = r("本文[[footnote]]注釈の内容[[/footnote]]続き。引用((bibcite ref1))。\n[[bibliography]]\n: ref1 : 出典テキスト\n[[/bibliography]]");
  assert.match(html, /footnote-ref" id="fnref-1"><a href="#fn-1">\[1\]<\/a>/);
  assert.match(html, /footnote-block/);
  assert.match(html, /<li id="fn-1">注釈の内容/);
  assert.match(html, /bibcite"><a href="#bib-ref1">\[1\]<\/a>/);
  assert.match(html, /<li id="bib-ref1">\[1\] 出典テキスト<\/li>/);
  const explicit = r('注[[footnote]]a[[/footnote]]\n[[footnoteblock title="注"]]\n後文');
  assert.match(explicit, /<b>注<\/b>/);
  assert.equal((explicit.match(/footnote-block/g) || []).length, 1);
});

test("表: パイプ形式（見出し・列結合）と tableタグ形式", () => {
  const pipe = r("||~ 項目 ||~ 表示 ||\n|| 室温 || 36.5℃ ||\n|| 結合 |||| 値 ||");
  assert.match(pipe, /<table class="wikidot-table"><tr><th>項目<\/th><th>表示<\/th><\/tr>/);
  assert.match(pipe, /<td colspan="2">結合<\/td><td>値<\/td>/);
  const tag = r('[[table class="x"]]\n[[row]]\n[[hcell]]地域[[/hcell]]\n[[/row]]\n[[row]]\n[[cell]]画面前[[/cell]]\n[[/row]]\n[[/table]]');
  assert.match(tag, /<table class="wikidot-table x">/);
  assert.match(tag, /<th>地域<\/th>/);
  assert.match(tag, /<td>画面前<\/td>/);
});

test("配置ブロック・div・フロート解除・中央寄せ行", () => {
  assert.match(r("[[=]]\n中央\n[[/=]]"), /align-block" style="text-align:center"/);
  assert.match(r("[[==]]\n両端\n[[/==]]"), /text-align:justify/);
  assert.match(r("[[<]]\n左\n[[/<]]"), /text-align:left/);
  assert.match(r("[[>]]\n右\n[[/>]]"), /text-align:right/);
  assert.match(r("= 中央の一行"), /<p class="align-center">中央の一行<\/p>/);
  const div = r('[[div class="notice"]]\n外側\n[[div class="blockquote"]]\n内側\n[[/div]]\n[[/div]]');
  assert.match(div, /wiki-div notice/);
  assert.match(div, /wiki-div blockquote/);
  assert.match(r("~~~~"), /clear-float/);
});

test("code / math", () => {
  const code = r('[[code type="javascript"]]\nconst x = "<tag>";\n[[/code]]');
  assert.match(code, /<pre class="wiki-code"><code class="language-javascript">/);
  assert.match(code, /&lt;tag&gt;/);
  assert.match(r("[[math]]\nx^2\n[[/math]]"), /math-block/);
  assert.match(r("[[$ x^2 $]]"), /<span class="math">x\^2<\/span>/);
});

test("user / file / button / iftags", () => {
  assert.match(r("[[user 管理者]]"), /href="#\/user\/1"/);
  assert.match(r("[[*user 管理者]]"), /user-avatar/);
  assert.match(r("[[user 未登録者]]"), /user-link/);
  assert.match(r("[[file 待合室.jpg | 写真ファイル]]"), /href="\/media\/%E5%BE%85%E5%90%88%E5%AE%A4\.jpg"[^>]*>写真ファイル<\/a>/);
  assert.match(r("[[button edit]]"), /href="#\/edit\/level-147-ss"/);
  assert.match(r("[[button history]]"), /href="#\/history\/level-147-ss"/);
  assert.match(r("[[button print]]"), /data-wiki-print/);
  assert.match(r("[[button unknown]]"), /btn small disabled/);
  assert.match(r("[[iftags +待合室]]表示[[/iftags]]"), /表示/);
  assert.doesNotMatch(r("[[iftags -待合室]]非表示[[/iftags]]"), /非表示/);
  assert.doesNotMatch(r("[[iftags +廊下]]非表示[[/iftags]]"), /非表示/);
});

test("module Rate / ListPages / 未知モジュール / 無効化", () => {
  const rate = r("[[module Rate]]");
  assert.match(rate, /rate-widget" data-rate-page="level-147-ss"/);
  assert.match(rate, /data-rate-score>\+3<\/span>/);
  assert.match(rate, /rate-btn active" data-rate-value="1"/);
  assert.match(rate, /data-rate-value="-1"/);
  assert.match(rate, /data-rate-value="0"/);
  const list = r('[[module ListPages category="level" limit="10"]]');
  assert.match(list, /listpages/);
  assert.match(list, /Level 147-SS「放送終了後の待合室」/);
  assert.match(list, /Level 365-SS「体温の廊下」/);
  assert.doesNotMatch(list, /実体X/);
  const byTag = r('[[module ListPages tags="廊下"]]');
  assert.match(byTag, /体温の廊下/);
  assert.doesNotMatch(byTag, /待合室」/);
  assert.match(r("[[module UnknownModule]]"), /\[\[module UnknownModule\]\]/);
  assert.doesNotMatch(r("[[module Rate]]", { ...opts, allowModules: false }), /rate-widget/);
});

test("iframe / embed / html は実装せずプレーン表示", () => {
  for (const src of ['[[iframe https://example.com]]', "[[embed]]x[[/embed]]", "[[html]]<b>x</b>[[/html]]"]) {
    const html = r(src);
    assert.doesNotMatch(html, /<iframe/);
    assert.doesNotMatch(html, /<b>x<\/b>/);
    assert.match(html, /&lt;|\[\[/);
  }
});

test("XSSエスケープと壊れた構文で落ちない", () => {
  const html = r('<script>alert(1)</script> <img src=x onerror=alert(1)> **未閉鎖 [[image [[include [[tabview]] [[div class="x"');
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;script&gt;/);
  for (const src of ["", "[[", "]]]", "[[include", "[[collapsible]]閉じ忘れ", "|| 表 ||", "[[footnote]]閉じ忘れ", null, undefined]) {
    assert.equal(typeof r(src), "string");
  }
});

test("後方互換: MediaWiki風・Markdown風の旧構文", () => {
  assert.match(r("[[ファイル:待合室.jpg|サムネイル|右|300px|正面の人々]]"), /wiki-figure thumb align-right/);
  assert.match(r("[[147-SS]]"), /href="#\/wiki\/level-147-ss"/);
  assert.match(r("{{警告|立つな}}"), /notice wiki-warning/);
  assert.match(r("{{引用|本日の人数は、以上です|霧見テレビ}}"), /wiki-quote/);
  assert.match(r("== 概要 ==\n'''太字''' と ''斜体''"), /<h3 id="toc0">概要<\/h3>/);
  assert.match(r("== 概要 ==\n'''太字'''"), /<strong>太字<\/strong>/);
  assert.match(r("## 見出し\n- 項目"), /<h3 id="toc0">見出し<\/h3>/);
  assert.match(r("{{mono}}"), /<tt class="mono">mono<\/tt>/);
});

test("シード記事がWikidot構文として描画できる", async () => {
  const { SEED_PAGES } = await import("../../seed-data.js");
  const seedOpts = {
    ...opts,
    pages: SEED_PAGES,
    resolvePage: (t) => {
      const p = SEED_PAGES.find((x) => x.slug === t || x.title === t ||
        x.structured?.designation === t ||
        (x.structured?.designation || "").replace(/^Level\s*/i, "") === t);
      return p ? p.slug : null;
    },
    getPage: (t) => SEED_PAGES.find((x) => x.slug === t) || null,
  };
  for (const slug of ["level-147-ss", "level-365-ss", "level-100-ss"]) {
    const page = SEED_PAGES.find((p) => p.slug === slug);
    assert.match(page.body, /\[\[module Rate\]\]/);
    assert.match(page.body, /\[\[toc\]\]|\[\[f>toc\]\]/);
    assert.match(page.body, /^\+ /m);
    const html = renderWiki(page.body, { ...seedOpts, currentPage: page, rating: { score: 0, count: 0, myVote: 0 } });
    assert.match(html, /rate-widget/);
    assert.match(html, /wiki-toc/);
    assert.match(html, /wikidot-tabview/);
    if (slug === "level-100-ss") assert.match(html, /bibliography/);
    else assert.match(html, /footnote-block/);
    assert.doesNotMatch(html, /redlink/);
    assert.doesNotMatch(html, /<script/);
  }
});
