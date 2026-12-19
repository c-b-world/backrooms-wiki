// Backrooms Wiki 構文パーサ（フロント / テスト共有、Workerからも import 可）
// Wikidot構文の再現を標準とする（公式ハンドブック準拠、SCP/Backrooms Wikidotで
// よく使うものを優先）。既存のMediaWiki風・Markdown風構文は後方互換として残す。
//
// 主なWikidot構文:
//   見出し + 〜 ++++++ / **太字** //斜体// __下線__ --取消-- {{等幅}}
//   ^^上付き^^ ,,下付き,, ##色|文字## [[size 120%]]..[[/size]]
//   [[span style="..."]]..[[/span]] @@リテラル@@ [!-- コメント --]
//   段落・----・>引用（>>ネスト）・*箇条書き・#番号付き・:用語 :定義
//   [[[ページ|表示]]] [[[category:ページ]]] [[[ページ#アンカー|表示]]]
//   [https://… 表示] [*https://… 表示]（新規タブ）URL自動リンク
//   [[# アンカー]] [#アンカー 表示]
//   [[image ファイル width="300px" alt="…" link="…"]] 配置 [[=image [[<image
//   [[>image [[f<image [[f>image / [[gallery]]…[[/gallery]]
//   [[include component:image-block |name=… |caption=… |width=300px |align=right]]
//   [[include ページ var=value]] + {$var} 置換（深さ制限・循環検出）
//   component:warning / component:level-class
//   [[toc]] [[f>toc]] [[f<toc]] / [[collapsible]] / [[tabview]] [[tab 題]]
//   [[footnote]] [[footnoteblock]] / [[bibliography]] ((bibcite label))
//   表 ||~見出し||セル||（列結合） / [[table]][[row]][[cell]]
//   配置 [[<]] [[>]] [[=]] [[==]] / 行頭 = 中央寄せ
//   [[div class="…" style="…"]]（ネスト可） / ~~~~ フロート解除
//   [[code type="javascript"]] / [[math]] / [[$ … $]] / [[eref label]]
//   [[user 名前]] [[*user 名前]] / [[file 名前 | 表示]]
//   [[button edit]] 等 / [[iftags +tag -tag]]…[[/iftags]]
//   [[module Rate]] / [[module ListPages category="level" tags="…" limit="10"]]
// [[iframe]] [[embed]] [[html]] 等の任意HTML/スクリプト埋め込みは
// セキュリティのため実装しない（プレーン表示）。
// HTMLは必ずエスケープする。壊れた構文でも例外を投げずプレーン表示に落とす。
//
// renderWiki(src, opts) の opts:
//   resolvePage(title) -> slug|null     内部リンク解決
//   mediaUrl(name) -> url               アップロード画像の配信URL
//   getPage(target) -> page|null        [[include]] 用（body必須）
//   pages: page[]                       [[module ListPages]] / include解決用
//   currentPage: page                   iftags / button / Rate の対象
//   rating: {score, count, myVote}      [[module Rate]] 表示用
//   resolveUser(name) -> {id,name,avatar}|null
//   allowModules: false で module を無効化（コメント等）

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---- style / class サニタイズ ----
const ALLOWED_STYLE_PROPS = new Set([
  "color", "background-color", "background", "font-size", "font-weight",
  "font-style", "font-family", "text-align", "float", "clear", "width",
  "max-width", "min-width", "height", "max-height", "margin", "margin-top",
  "margin-bottom", "margin-left", "margin-right", "padding", "padding-top",
  "padding-bottom", "padding-left", "padding-right", "border", "border-top",
  "border-bottom", "border-left", "border-right", "border-radius",
  "line-height", "letter-spacing", "text-decoration", "vertical-align",
  "display", "overflow", "opacity",
]);
export function sanitizeStyle(style) {
  const out = [];
  for (const decl of String(style || "").split(";")) {
    const i = decl.indexOf(":");
    if (i === -1) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const value = decl.slice(i + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop) || !value) continue;
    if (/url\s*\(|expression\s*\(|javascript:|-moz-binding|behavior|[<>{}\\]/i.test(value)) continue;
    if (value.includes("(") && !/^(rgb|rgba|hsl|hsla)\([\d\s.,%]+\)$/i.test(value)) continue;
    if (prop === "display" && !/^(block|inline|inline-block|flex|grid|none)$/i.test(value)) continue;
    if (prop === "float" && !/^(left|right|none)$/i.test(value)) continue;
    if (prop === "position") continue;
    out.push(prop + ":" + value);
  }
  return out.join(";");
}
export function sanitizeClass(cls) {
  return String(cls || "").split(/\s+/)
    .filter((t) => /^[A-Za-z_][A-Za-z0-9_-]*$/.test(t)).slice(0, 12).join(" ");
}
function styleAttr(style) {
  const s = sanitizeStyle(style);
  return s ? ` style="${esc(s)}"` : "";
}
function classAttr(base, extra) {
  const c = [base, sanitizeClass(extra)].filter(Boolean).join(" ");
  return c ? ` class="${esc(c)}"` : "";
}

// ---- 属性パース: key="value" key='value' key=value 裸トークン ----
export function parseAttrs(input) {
  const attrs = {}, bare = [];
  const re = /([A-Za-z_][\w-]*)\s*=\s*("[^"]*"|'[^']*'|[^\s]+)|([^\s]+)/g;
  let m;
  while ((m = re.exec(String(input || "")))) {
    if (m[3] !== undefined) bare.push(m[3]);
    else {
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      attrs[m[1].toLowerCase()] = v;
    }
  }
  return { attrs, bare };
}

// ---- 旧MediaWiki風ファイル構文（後方互換） ----
const FILE_PREFIX = /^(?:ファイル|File|file|画像|Image|image)\s*:\s*(.+)$/;
const CATEGORY_PREFIX = /^(?:カテゴリ|Category|category)\s*:\s*(.+)$/;
export function parseFileSyntax(inner) {
  const parts = inner.split("|").map((p) => p.trim());
  const name = parts[0];
  const opts = { name, thumb: false, align: "", width: null, caption: "" };
  const rest = parts.slice(1);
  rest.forEach((part, i) => {
    const low = part.toLowerCase();
    if (["サムネイル", "thumb", "thumbnail"].includes(low)) opts.thumb = true;
    else if (["右", "right"].includes(low)) opts.align = "right";
    else if (["左", "left"].includes(low)) opts.align = "left";
    else if (["中央", "center", "centre"].includes(low)) opts.align = "center";
    else if (/^\d{2,4}px$/.test(low)) opts.width = Math.min(1200, parseInt(low, 10));
    else if (i === rest.length - 1) opts.caption = part;
    else opts.caption = opts.caption ? opts.caption + "|" + part : part;
  });
  return opts;
}

const KNOWN_TEMPLATES = ["警告", "注意", "引用", "折りたたみ", "危険度"];
const MAX_INCLUDE_DEPTH = 5;

export function renderWiki(src, opts = {}) {
  const ctx = {
    opts,
    headings: [],
    footnotes: [],
    bibliography: new Map(), // label -> {num, text}
    bibCount: 0,
    literals: [],
    tocTokens: [],
    footnoteBlockTokens: [],
    bibciteTokens: [],
    includeStack: [],
    tabSeq: 0,
  };
  if (opts.currentPage) {
    ctx.includeStack.push(String(opts.currentPage.slug || opts.currentPage.title || ""));
  }

  // @@リテラル@@ と [!-- コメント --] を先に退避・除去
  let text = String(src || "");
  text = text.replace(/@@([\s\S]*?)@@/g, (m, inner) => {
    ctx.literals.push(inner);
    return "\uE000L" + (ctx.literals.length - 1) + "\uE001";
  });
  text = text.replace(/\[!--[\s\S]*?--\]/g, "");

  let html = parseBlocks(text, 0);

  // [[toc]] の後置換（見出し収集後）
  for (const token of ctx.tocTokens) {
    html = html.split(token.token).join(renderToc(token.align));
  }
  // 脚注ブロック（なければ末尾に自動表示）
  if (ctx.footnotes.length) {
    const block = renderFootnoteBlock(ctx.footnoteBlockTitle || "脚注");
    if (ctx.footnoteBlockTokens.length) {
      for (const token of ctx.footnoteBlockTokens) html = html.split(token).join(block);
    } else {
      html += block;
    }
  } else {
    for (const token of ctx.footnoteBlockTokens) html = html.split(token).join("");
  }
  // bibcite / eref の後置換
  for (const bc of ctx.bibciteTokens) {
    const entry = ctx.bibliography.get(bc.label);
    const replacement = entry
      ? `<sup class="bibcite"><a href="#bib-${esc(anchorId(bc.label))}">[${entry.num}]</a></sup>`
      : `<sup class="bibcite">[?]</sup>`;
    html = html.split(bc.token).join(replacement);
  }
  return html || '<p class="muted">未記入</p>';

  // ================= ヘルパー =================
  function anchorId(s) {
    return String(s || "").trim().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_-]/gu, "") || "anchor";
  }
  function plainText(s) {
    return String(s || "")
      .replace(/\[\[\[([^\]|]+)(?:\|([^\]]+))?\]\]\]/g, (m, a, b) => b || a)
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a)
      .replace(/\*\*|__|\/\/|--|'''+|''|\^\^|,,|##/g, "")
      .trim();
  }
  function pageByTarget(target) {
    const t = String(target || "").trim();
    if (!t) return null;
    if (opts.getPage) {
      const p = opts.getPage(t);
      if (p) return p;
    }
    const pages = opts.pages || [];
    const slugGuess = t.toLowerCase().replace(/[:\s]+/g, "-");
    return pages.find((p) =>
      p.slug === t || p.slug === slugGuess || p.title === t ||
      p.structured?.designation === t ||
      (p.structured?.designation || "").replace(/^Level\s*/i, "") === t ||
      (p.structured?.designation && `${p.structured.designation}「${p.title}」` === t)) || null;
  }
  function slugForTarget(target) {
    const t = String(target || "").trim();
    const p = pageByTarget(t);
    if (p) return p.slug;
    if (opts.resolvePage) {
      const slug = opts.resolvePage(t);
      if (slug) return slug;
    }
    // [[[category:ページ]]] 形式: 接頭辞を外して解決し直す
    const colon = t.indexOf(":");
    if (colon > 0) {
      const rest = t.slice(colon + 1).trim();
      const p2 = pageByTarget(rest);
      if (p2) return p2.slug;
      if (opts.resolvePage) return opts.resolvePage(rest);
    }
    return null;
  }
  function pageHref(slug, anchor) {
    return "#/wiki/" + encodeURIComponent(slug) +
      (anchor ? "?anchor=" + encodeURIComponent(anchorId(anchor)) : "");
  }
  function mediaSrc(name) {
    const n = String(name || "").trim();
    if (/^https:\/\//i.test(n)) return n;
    if (/^(?:https?:)?\/\//i.test(n) || /^(?:javascript|data|vbscript):/i.test(n)) return null;
    return opts.mediaUrl ? opts.mediaUrl(n) : "/media/" + encodeURIComponent(n);
  }
  function renderToc(align) {
    if (!ctx.headings.length) return "";
    const min = Math.min(...ctx.headings.map((h) => h.level));
    const build = (start, level) => {
      let out = "<ol>";
      let i = start;
      while (i < ctx.headings.length && ctx.headings[i].level >= level) {
        const h = ctx.headings[i];
        if (h.level > level) break;
        out += `<li><a href="#${h.id}">${esc(h.text)}</a>`;
        i++;
        if (i < ctx.headings.length && ctx.headings[i].level > level) {
          const [sub, next] = build(i, ctx.headings[i].level);
          out += sub;
          i = next;
        }
        out += "</li>";
      }
      return [out + "</ol>", i];
    };
    const [list] = build(0, min);
    const cls = align === "right" ? "wiki-toc float-right"
      : align === "left" ? "wiki-toc float-left" : "wiki-toc";
    return `<nav class="${cls}" aria-label="目次"><b>目次</b>${list}</nav>`;
  }
  function renderFootnoteBlock(title) {
    const items = ctx.footnotes.map((fn, i) =>
      `<li id="fn-${i + 1}">${inline(fn)} <a href="#fnref-${i + 1}" aria-label="本文へ戻る">↩</a></li>`).join("");
    return `<div class="footnote-block"><b>${esc(title)}</b><ol>${items}</ol></div>`;
  }

  // ================= インライン =================
  function inline(rawText) {
    const stash = [];
    const put = (htmlStr) => {
      stash.push(htmlStr);
      return "\uE010" + (stash.length - 1) + "\uE011";
    };
    let t = String(rawText ?? "");

    // リテラル・改行マーカー・コードスパン
    t = t.replace(/\uE000L(\d+)\uE001/g, (m, i) => put(esc(ctx.literals[Number(i)] ?? "")));
    t = t.replace(/\uE020BR\uE021/g, () => put("<br>"));
    t = t.replace(/`([^`]+)`/g, (m, c) => put(`<code>${esc(c)}</code>`));
    // 数式 [[$ … $]]
    t = t.replace(/\[\[\$\s*([\s\S]*?)\s*\$\]\]/g, (m, c) =>
      put(`<span class="math">${esc(c)}</span>`));
    // 脚注
    t = t.replace(/\[\[footnote\]\]([\s\S]*?)\[\[\/footnote\]\]/g, (m, c) => {
      ctx.footnotes.push(c.trim());
      const n = ctx.footnotes.length;
      return put(`<sup class="footnote-ref" id="fnref-${n}"><a href="#fn-${n}">[${n}]</a></sup>`);
    });
    // bibcite / eref
    t = t.replace(/\(\(bibcite\s+([^\s)]+)\)\)/g, (m, label) => {
      const token = "\uE012B" + ctx.bibciteTokens.length + "\uE013";
      ctx.bibciteTokens.push({ token, label });
      return token;
    });
    t = t.replace(/\[\[eref\s+([^\]\s]+)\]\]/g, (m, label) => {
      const token = "\uE012B" + ctx.bibciteTokens.length + "\uE013";
      ctx.bibciteTokens.push({ token, label });
      return token;
    });
    // 内部リンク [[[ページ|表示]]]（[[ ]] より先）
    t = t.replace(/\[\[\[([^\]]+)\]\]\]/g, (m, inner) => put(renderTripleLink(inner)));
    // ペア構文 [[span]] [[size]] [[collapsible]] [[div]]（インライン出現時）
    t = t.replace(/\[\[span([^\]]*)\]\]([\s\S]*?)\[\[\/span\]\]/g, (m, attrStr, inner) => {
      const { attrs } = parseAttrs(attrStr);
      return put(`<span${classAttr("", attrs.class)}${styleAttr(attrs.style)}>${inline(inner)}</span>`);
    });
    t = t.replace(/\[\[size\s+([^\]]+)\]\]([\s\S]*?)\[\[\/size\]\]/g, (m, size, inner) => {
      const s = size.trim();
      const ok = /^\d+(\.\d+)?(%|px|em|rem)$/.test(s);
      return put(ok ? `<span style="font-size:${esc(s)}">${inline(inner)}</span>` : inline(inner));
    });
    t = t.replace(/\[\[collapsible([^\]]*)\]\]([\s\S]*?)\[\[\/collapsible\]\]/g,
      (m, attrStr, inner) => put(renderCollapsible(attrStr, inner)));
    t = t.replace(/\[\[div([^\]]*)\]\]([\s\S]*?)\[\[\/div\]\]/g, (m, attrStr, inner) => {
      const { attrs } = parseAttrs(attrStr);
      return put(`<div${classAttr("wiki-div", attrs.class)}${styleAttr(attrs.style)}>${parseBlocks(inner, 0)}</div>`);
    });
    // [[...]] 一般（入れ子対応スキャン）
    t = scanBrackets(t, put);
    // 既知テンプレート {{警告|…}}（{{等幅}} と衝突回避: 既知名+パイプのみ）
    const tmplRe = new RegExp("\\{\\{(" + KNOWN_TEMPLATES.join("|") + ")\\|([\\s\\S]*?)\\}\\}", "g");
    t = t.replace(tmplRe, (m, name, rest) => put(renderTemplate(name + "|" + rest)));
    // 等幅 {{…}}
    t = t.replace(/\{\{([^{}]+)\}\}/g, (m, c) => put(`<tt class="mono">${esc(c)}</tt>`));
    // 外部リンク [*https:// 表示]（新規タブ）/ [https:// 表示]
    t = t.replace(/\[\*(https:\/\/[^\s\]]+)(?:\s+([^\]]+))?\]/g, (m, url, label) =>
      put(`<a href="${esc(url)}" rel="noopener noreferrer" target="_blank">${inline(label || url)}</a>`));
    t = t.replace(/\[(https:\/\/[^\s\]]+)(?:\s+([^\]]+))?\]/g, (m, url, label) =>
      put(`<a href="${esc(url)}" rel="noopener noreferrer" target="_blank">${inline(label || url)}</a>`));
    // アンカーリンク [#名前 表示]
    t = t.replace(/\[#([^\s\]]+)(?:\s+([^\]]+))?\]/g, (m, name, label) =>
      put(`<a href="#${esc(anchorId(name))}">${inline(label || name)}</a>`));
    // Markdownリンク [表示](https://…)（後方互換）
    t = t.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, (m, label, url) =>
      put(`<a href="${esc(url)}" rel="noopener noreferrer" target="_blank">${inline(label)}</a>`));
    // URL自動リンク
    t = t.replace(/https:\/\/[^\s<>"'）】]+/g, (url) => {
      const trimmed = url.replace(/[.,;:!?]+$/, "");
      const rest = url.slice(trimmed.length);
      return put(`<a href="${esc(trimmed)}" rel="noopener noreferrer" target="_blank">${esc(trimmed)}</a>`) + rest;
    });

    // 残りをエスケープしてから文字装飾
    t = esc(t);
    // 色 ##色|文字## / ##色,背景|文字##
    t = t.replace(/##([A-Za-z]+|#[0-9a-fA-F]{3,8}|[0-9a-fA-F]{6})(?:,([A-Za-z]+|#[0-9a-fA-F]{3,8}|[0-9a-fA-F]{6}))?\|([\s\S]+?)##/g,
      (m, color, bg, inner) => {
        const okColor = (c) => /^#[0-9a-fA-F]{3,8}$/.test(c) ||
          ["red", "blue", "green", "black", "white", "gray", "grey", "orange", "purple",
           "pink", "brown", "yellow", "cyan", "magenta", "lime", "navy", "teal", "maroon",
           "olive", "silver", "gold"].includes(c.toLowerCase());
        const norm = (c) => (/^[0-9a-fA-F]{6}$/.test(c) ? "#" + c : c);
        color = norm(color); if (bg) bg = norm(bg);
        if (!okColor(color) || (bg && !okColor(bg))) return m;
        const style = "color:" + color + (bg ? ";background-color:" + bg : "");
        return `<span style="${esc(style)}">${inner}</span>`;
      });
    t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    t = t.replace(/&#39;&#39;&#39;([\s\S]+?)&#39;&#39;&#39;/g, "<strong>$1</strong>");
    t = t.replace(/__([^_]+)__/g, "<u>$1</u>");
    t = t.replace(/--([^-]+)--/g, "<s>$1</s>");
    t = t.replace(/\^\^([^^]+)\^\^/g, "<sup>$1</sup>");
    t = t.replace(/,,([^,]+),,/g, "<sub>$1</sub>");
    t = t.replace(/\/\/([^/]+)\/\//g, "<em>$1</em>");
    t = t.replace(/&#39;&#39;([\s\S]+?)&#39;&#39;/g, "<em>$1</em>");
    // stash復元（入れ子対応のため繰り返し）
    for (let guard = 0; guard < 10 && /\uE010\d+\uE011/.test(t); guard++) {
      t = t.replace(/\uE010(\d+)\uE011/g, (m, i) => stash[Number(i)] ?? "");
    }
    return t;
  }

  function scanBrackets(t, put) {
    let out = "", i = 0;
    while (i < t.length) {
      const start = t.indexOf("[[", i);
      if (start === -1) { out += t.slice(i); break; }
      let depth = 0, j = start, end = -1;
      while (j < t.length - 1) {
        if (t.startsWith("[[", j)) { depth++; j += 2; }
        else if (t.startsWith("]]", j)) { depth--; j += 2; if (depth === 0) { end = j; break; } }
        else j++;
      }
      if (end === -1) { out += t.slice(i); break; }
      out += t.slice(i, start) + put(renderBracket(t.slice(start + 2, end - 2)));
      i = end;
    }
    return out;
  }

  function renderTripleLink(inner) {
    const [targetPart, ...labelParts] = inner.split("|");
    const target = targetPart.trim();
    const label = labelParts.join("|").trim() || target;
    const [pagePart, anchor] = target.split("#");
    const slug = slugForTarget(pagePart.trim());
    if (slug) return `<a href="${pageHref(slug, anchor)}">${inline(label)}</a>`;
    return `<a class="redlink" title="まだ存在しないページ（クリックで新規作成）" href="#/new?title=${encodeURIComponent(pagePart.trim())}">${inline(label)}</a>`;
  }

  function renderBracket(innerRaw) {
    const inner = innerRaw.trim();
    // 画像 [[image …]] と配置バリアント
    let m = inner.match(/^(f[<>]|[<>=])?\s*image\s+([\s\S]+)$/i);
    if (m) return renderImage(m[2], m[1] || "");
    // include / module / toc / footnoteblock
    m = inner.match(/^include\s+([\s\S]+)$/i);
    if (m) return renderInclude(m[1]);
    m = inner.match(/^module\s+([\s\S]+)$/i);
    if (m) return renderModule(m[1]);
    if (/^(f[<>])?toc$/i.test(inner)) {
      const align = inner.toLowerCase().startsWith("f>") ? "right"
        : inner.toLowerCase().startsWith("f<") ? "left" : "";
      const token = "\uE014T" + ctx.tocTokens.length + "\uE015";
      ctx.tocTokens.push({ token, align });
      return token;
    }
    m = inner.match(/^footnoteblock(?:\s+([\s\S]+))?$/i);
    if (m) {
      const { attrs } = parseAttrs(m[1] || "");
      if (attrs.title) ctx.footnoteBlockTitle = attrs.title;
      const token = "\uE016F" + ctx.footnoteBlockTokens.length + "\uE017";
      ctx.footnoteBlockTokens.push(token);
      return token;
    }
    // アンカー定義 [[# 名前]]
    m = inner.match(/^#\s*(.+)$/);
    if (m) return `<span id="${esc(anchorId(m[1]))}"></span>`;
    // ユーザー [[user 名]] [[*user 名]]
    m = inner.match(/^(\*?)user\s+(.+)$/i);
    if (m) return renderUser(m[2].trim(), m[1] === "*");
    // ファイルリンク [[file 名前 | 表示]]
    m = inner.match(/^file\s+([^|]+)(?:\|([\s\S]+))?$/i);
    if (m) {
      const src = mediaSrc(m[1].trim());
      const label = (m[2] || m[1]).trim();
      if (!src) return esc("[[" + innerRaw + "]]");
      return `<a href="${esc(src)}" rel="noopener noreferrer" target="_blank">${inline(label)}</a>`;
    }
    // ボタン [[button edit]] 等
    m = inner.match(/^button\s+([A-Za-z]+)(?:\s+([\s\S]+))?$/i);
    if (m) return renderButton(m[1].toLowerCase(), (m[2] || "").trim());
    // 任意HTML埋め込み系は無効（プレーン表示）
    if (/^(iframe|embed|html|script|form|input|video|audio)\b/i.test(inner)) {
      return esc("[[" + innerRaw + "]]");
    }
    // 旧MediaWiki風ファイル [[ファイル:…]]
    const fileM = inner.match(FILE_PREFIX);
    if (fileM) return renderLegacyFile(inner.slice(inner.indexOf(":") + 1).trim());
    // カテゴリ [[カテゴリ:…]] / [[category:…]]（単独リンクとして）
    const catM = inner.match(CATEGORY_PREFIX);
    if (catM && !pageByTarget(inner.split("|")[0].trim())) {
      const cat = catM[1].split("|")[0].trim();
      const label = inner.split("|")[1]?.trim() || ("カテゴリ:" + cat);
      return `<a href="#/category/${encodeURIComponent(cat)}">${inline(label)}</a>`;
    }
    // 旧内部リンク [[147-SS]] [[Level 147-SS|表示]]
    return renderTripleLink(inner);
  }

  function renderImage(rest, alignPrefix) {
    const { attrs, bare } = parseAttrs(rest);
    const name = bare[0] || attrs.name || attrs.src || "";
    const src = mediaSrc(name);
    if (!src) return esc("[[image " + rest + "]]");
    const align = alignPrefix === "=" ? "center" : alignPrefix === "<" ? "left"
      : alignPrefix === ">" ? "right" : alignPrefix === "f<" ? "float-left"
      : alignPrefix === "f>" ? "float-right" : (attrs.align || "");
    const width = /^\d{1,4}(px|%)$/.test(attrs.width || "") ? attrs.width : null;
    const height = /^\d{1,4}(px|%)$/.test(attrs.height || "") ? attrs.height : null;
    const imgStyle = [width ? "width:" + width : "", height ? "height:" + height : "",
      sanitizeStyle(attrs.style || "")].filter(Boolean).join(";");
    let img = `<img src="${esc(src)}" alt="${esc(attrs.alt || name)}" loading="lazy"` +
      classAttr("", attrs.class) + (imgStyle ? ` style="${esc(imgStyle)}"` : "") + ">";
    if (attrs.link) {
      const slug = slugForTarget(attrs.link);
      if (/^https:\/\//i.test(attrs.link)) {
        img = `<a href="${esc(attrs.link)}" rel="noopener noreferrer" target="_blank">${img}</a>`;
      } else if (slug) {
        img = `<a href="${pageHref(slug)}">${img}</a>`;
      }
    }
    const cls = ["wiki-image", align ? "align-" + align : ""].filter(Boolean).join(" ");
    return `<figure class="${cls}">${img}</figure>`;
  }

  function renderLegacyFile(inner) {
    const f = parseFileSyntax(inner);
    if (!f.name) return esc("[[ファイル:" + inner + "]]");
    const src = mediaSrc(f.name);
    if (!src) return esc("[[ファイル:" + inner + "]]");
    const width = f.width || (f.thumb ? 300 : null);
    const cls = ["wiki-figure", f.thumb ? "thumb" : "", f.align ? "align-" + f.align : ""].filter(Boolean).join(" ");
    const style = width ? ` style="max-width:${width}px"` : "";
    const caption = f.caption ? `<figcaption>${inline(f.caption)}</figcaption>` : "";
    return `<figure class="${cls}"${style}><img src="${esc(src)}" alt="${esc(f.caption || f.name)}" loading="lazy">${caption}</figure>`;
  }

  function renderUser(name, withAvatar) {
    const user = opts.resolveUser ? opts.resolveUser(name) : null;
    const label = esc(user?.name || name);
    const avatar = withAvatar
      ? (user?.avatar
        ? `<img class="user-avatar" src="${esc(user.avatar)}" alt="">`
        : `<span class="avatar-fallback user-avatar">${esc(name.slice(0, 1))}</span>`)
      : "";
    if (user?.id) return `<a class="user-link" href="#/user/${user.id}">${avatar}${label}</a>`;
    return `<a class="user-link" href="#/search?q=${encodeURIComponent(name)}">${avatar}${label}</a>`;
  }

  function renderButton(kind, arg) {
    const slug = opts.currentPage?.slug || "";
    const labels = { edit: "編集", history: "履歴", talk: "トーク", source: "ソース",
      print: "印刷", backlinks: "バックリンク", tags: "タグ", files: "ファイル" };
    const label = arg || labels[kind] || kind;
    if (kind === "print") {
      return `<button type="button" class="btn small" data-wiki-print>${esc(label)}</button>`;
    }
    const routes = { edit: "#/edit/", history: "#/history/", talk: "#/talk/" };
    if (routes[kind] && slug) {
      return `<a class="btn small" href="${routes[kind]}${encodeURIComponent(slug)}">${esc(label)}</a>`;
    }
    if (kind === "files") return `<a class="btn small" href="#/media">${esc(label)}</a>`;
    if (kind === "tags" && opts.currentPage?.tags?.length) {
      return `<a class="btn small" href="#/tag/${encodeURIComponent(opts.currentPage.tags[0])}">${esc(label)}</a>`;
    }
    // 未対応（source/backlinks等）は安全に表示のみ
    return `<span class="btn small disabled" aria-disabled="true">${esc(label)}</span>`;
  }

  function renderCollapsible(attrStr, inner) {
    const { attrs } = parseAttrs(attrStr || "");
    const show = attrs.show || "+ 開く";
    const hide = attrs.hide || "- 閉じる";
    const folded = attrs.folded !== "no";
    return `<details class="wiki-collapse wikidot-collapsible"${folded ? "" : " open"}>` +
      `<summary><span class="collapse-show">${inline(show)}</span>` +
      `<span class="collapse-hide">${inline(hide)}</span></summary>` +
      `<div>${parseBlocks(inner, 0)}</div></details>`;
  }

  function renderTemplate(inner) {
    const parts = inner.split("|");
    const name = (parts[0] || "").trim();
    const args = parts.slice(1);
    switch (name) {
      case "警告":
        return `<div class="notice wiki-warning"><b>⚠ 警告</b><div>${parseBlocks(args.join("|"), 0)}</div></div>`;
      case "注意":
        return `<div class="notice wiki-caution"><b>注意</b><div>${parseBlocks(args.join("|"), 0)}</div></div>`;
      case "引用": {
        const cite = args.length > 1 ? `<footer>— ${inline(args[args.length - 1])}</footer>` : "";
        const bodyText = args.length > 1 ? args.slice(0, -1).join("|") : (args[0] || "");
        return `<blockquote class="wiki-quote">${parseBlocks(bodyText, 0)}${cite}</blockquote>`;
      }
      case "折りたたみ":
        return renderCollapsible(`show="+ ${args[0] || "詳細"}" hide="- ${args[0] || "詳細"}"`,
          args.slice(1).join("|"));
      case "危険度": {
        const level = (args[0] || "").trim();
        const cls = /Class [45]/.test(level) ? "red" : /Class [01]/.test(level) ? "green" : "";
        return `<span class="badge ${cls}">生存難易度 ${esc(level)}</span>`;
      }
      default:
        return esc("{{" + inner + "}}");
    }
  }

  // ---- include ----
  function parseIncludeArgs(rest) {
    // [[include target var=value | var2=value2]] / |name=value 形式
    const segments = String(rest).split(/\s*\|\s*(?=[A-Za-z_][\w-]*=)/);
    const first = segments[0].trim();
    const vars = {};
    const firstTokens = first.split(/\s+/);
    const target = firstTokens[0] || "";
    for (const tok of firstTokens.slice(1)) {
      const eq = tok.indexOf("=");
      if (eq > 0) vars[tok.slice(0, eq)] = tok.slice(eq + 1);
    }
    for (const seg of segments.slice(1)) {
      const eq = seg.indexOf("=");
      if (eq > 0) vars[seg.slice(0, eq).trim()] = seg.slice(eq + 1).trim();
    }
    return { target, vars };
  }
  function renderInclude(rest) {
    const { target, vars } = parseIncludeArgs(rest);
    const lower = target.toLowerCase();
    if (lower === "component:image-block") {
      const name = vars.name || vars.file || vars.src || "";
      const src = mediaSrc(name);
      if (!src) return esc("[[include " + rest + "]]");
      const align = ["right", "left", "center"].includes(vars.align) ? vars.align : "right";
      const width = /^\d{1,4}(px|%)$/.test(vars.width || "") ? vars.width : "300px";
      let img = `<img src="${esc(src)}" alt="${esc(vars.alt || vars.caption || name)}" loading="lazy">`;
      if (vars.link && /^https:\/\//i.test(vars.link)) {
        img = `<a href="${esc(vars.link)}" rel="noopener noreferrer" target="_blank">${img}</a>`;
      } else if (vars.link && slugForTarget(vars.link)) {
        img = `<a href="${pageHref(slugForTarget(vars.link))}">${img}</a>`;
      }
      const caption = vars.caption ? `<figcaption>${inline(vars.caption)}</figcaption>` : "";
      return `<figure class="image-block align-${align}" style="width:${esc(width)}">${img}${caption}</figure>`;
    }
    if (lower === "component:warning") {
      const title = vars.title || "⚠ 警告";
      const body = vars.body || vars.content || vars.message || "";
      return `<div class="notice wiki-warning"><b>${inline(title)}</b><div>${parseBlocks(body, 0)}</div></div>`;
    }
    if (lower === "component:level-class" || lower === "component:level-class-box") {
      const rows = [
        ["階層番号", vars.designation || vars.level],
        ["生存難易度", vars.class || vars.danger || vars.survival],
        ["安全性", vars.safety],
        ["実体の有無", vars.entities],
        ["推奨人数", vars.recommended],
        ["脅威レベル", vars.threat],
      ].filter(([, v]) => v);
      if (!rows.length) return esc("[[include " + rest + "]]");
      return `<div class="level-class"><table>${rows.map(([k, v]) =>
        `<tr><th>${esc(k)}</th><td>${inline(v)}</td></tr>`).join("")}</table></div>`;
    }
    if (lower.startsWith("component:")) {
      // 未知コンポーネントは安全にプレーン/赤リンク表示
      return `<div class="include-unknown">${esc("[[include " + target + "]]")}</div>`;
    }
    // 他ページ本文の取り込み
    const page = pageByTarget(target);
    if (!page || page.body === undefined || page.body === null) {
      const slug = slugForTarget(target);
      if (slug) return `<div class="include-unknown">[[include <a href="${pageHref(slug)}">${esc(target)}</a>]]</div>`;
      return `<div class="include-unknown"><a class="redlink" href="#/new?title=${encodeURIComponent(target)}">${esc(target)}</a></div>`;
    }
    const key = String(page.slug || page.title || target);
    if (ctx.includeStack.includes(key)) {
      return `<div class="notice wiki-warning"><b>⚠ include循環を検出しました</b><div>${esc(target)}</div></div>`;
    }
    if (ctx.includeStack.length > MAX_INCLUDE_DEPTH) {
      return `<div class="notice wiki-warning"><b>⚠ includeの深さ制限に達しました</b><div>${esc(target)}</div></div>`;
    }
    let body = String(page.body || "");
    body = body.replace(/\{\$([A-Za-z_][\w-]*)(?:\|([^}]*))?\}/g,
      (m, name, def) => vars[name] ?? def ?? "");
    ctx.includeStack.push(key);
    try {
      return `<div class="wiki-include">${parseBlocks(body, 0)}</div>`;
    } finally {
      ctx.includeStack.pop();
    }
  }

  // ---- module ----
  function renderModule(rest) {
    const trimmed = String(rest).trim();
    const nameMatch = trimmed.match(/^([A-Za-z]+)([\s\S]*)$/);
    const name = nameMatch ? nameMatch[1] : "";
    const attrStr = nameMatch ? nameMatch[2] : "";
    if (opts.allowModules === false) return esc("[[module " + rest + "]]");
    if (/^rate$/i.test(name)) {
      const { attrs } = parseAttrs(attrStr);
      const slug = attrs.page ? (slugForTarget(attrs.page) || attrs.page)
        : (opts.currentPage?.slug || "");
      const rating = opts.rating || {};
      const score = Number.isFinite(rating.score) ? rating.score
        : (opts.currentPage?.ratingScore ?? 0);
      const myVote = rating.myVote || 0;
      const scoreText = (score > 0 ? "+" : "") + score;
      return `<div class="rate-widget" data-rate-page="${esc(slug)}">` +
        `<span class="rate-label">評価</span>` +
        `<button type="button" class="rate-btn${myVote === 1 ? " active" : ""}" data-rate-value="1" aria-pressed="${myVote === 1}" title="+1">＋</button>` +
        `<span class="rate-score" data-rate-score>${esc(scoreText)}</span>` +
        `<button type="button" class="rate-btn${myVote === -1 ? " active" : ""}" data-rate-value="-1" aria-pressed="${myVote === -1}" title="-1">−</button>` +
        (myVote ? `<button type="button" class="rate-btn rate-cancel" data-rate-value="0" title="投票を取り消す">取消</button>` : "") +
        `</div>`;
    }
    if (/^listpages$/i.test(name)) {
      const { attrs } = parseAttrs(attrStr);
      let pages = [...(opts.pages || [])];
      if (attrs.category) {
        pages = pages.filter((p) => p.type === attrs.category ||
          (p.categories || []).includes(attrs.category));
      }
      if (attrs.type) pages = pages.filter((p) => p.type === attrs.type);
      if (attrs.tags) {
        const wanted = attrs.tags.split(/[\s,]+/).filter(Boolean);
        pages = pages.filter((p) => wanted.every((t) => (p.tags || []).includes(t)));
      }
      if (attrs.parent && opts.currentPage) {
        pages = pages.filter((p) => p.slug !== opts.currentPage.slug);
      }
      const order = (attrs.order || "").toLowerCase();
      const byTitle = (a, b) => String(a.title).localeCompare(String(b.title), "ja");
      if (order.startsWith("title")) pages.sort(byTitle);
      else if (order.startsWith("created")) pages.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      else if (order.startsWith("rating")) pages.sort((a, b) => (b.ratingScore || 0) - (a.ratingScore || 0));
      else pages.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      if (/desc$/.test(order) && order.startsWith("title")) pages.reverse();
      const limit = Math.min(100, Math.max(1, parseInt(attrs.limit || "10", 10) || 10));
      const items = pages.slice(0, limit).map((p) => {
        const designation = p.structured?.designation;
        const label = designation ? `${designation}「${p.title}」` : p.title;
        return `<li><a href="${pageHref(p.slug)}">${esc(label)}</a>` +
          (p.summary ? ` <span class="muted">${esc(p.summary)}</span>` : "") + `</li>`;
      }).join("");
      return `<ul class="listpages">${items || '<li class="muted">該当するページがありません</li>'}</ul>`;
    }
    // 未知モジュールは安全にプレーン表示
    return esc("[[module " + rest + "]]");
  }

  // ================= ブロック =================
  function parseBlocks(srcText, depth) {
    const lines = String(srcText || "").split("\n");
    let html = "";
    let i = 0;
    let para = [];
    const flushPara = () => {
      if (!para.length) return;
      let joined = "";
      para.forEach((line, idx) => {
        let l = line.trim();
        let br = "";
        if (idx < para.length - 1) {
          if (/_$/.test(l)) { l = l.replace(/\s*_$/, ""); br = "\uE020BR\uE021"; }
          else if (l.endsWith("\\")) { l = l.slice(0, -1); }
        }
        joined += (idx > 0 && !joined.endsWith("\uE021") ? " " : "") + l + br;
      });
      para = [];
      if (joined.trim()) html += `<p>${inline(joined)}</p>`;
    };

    // 閉じタグまでを取り出す（ネスト対応）。見つからなければ null
    function consumeBlock(tagPattern, closeTag) {
      const restText = lines.slice(i).join("\n");
      const openRe = new RegExp("^\\s*\\[\\[" + tagPattern + "([^\\]]*)\\]\\]");
      const open = restText.match(openRe);
      if (!open) return null;
      const afterOpen = restText.slice(open[0].length);
      const tagName = closeTag.replace(/^\//, "");
      const scanRe = new RegExp("\\[\\[(/?)" + tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\s[^\\]]*)?\\]\\]", "g");
      let nest = 1, m, closeStart = -1, closeEnd = -1;
      while ((m = scanRe.exec(afterOpen))) {
        if (m[1] === "/") { nest--; if (nest === 0) { closeStart = m.index; closeEnd = m.index + m[0].length; break; } }
        else nest++;
      }
      if (closeStart === -1) return null;
      const inner = afterOpen.slice(0, closeStart);
      const remainder = afterOpen.slice(closeEnd);
      const consumedLines = restText.slice(0, open[0].length + closeEnd).split("\n").length;
      i += consumedLines - 1;
      const restOfLine = remainder.split("\n")[0].trim();
      i += 1;
      if (restOfLine) lines.splice(i, 0, restOfLine);
      return { attrStr: open[1] || "", inner };
    }

    while (i < lines.length) {
      const rawLine = lines[i].replace(/\r$/, "");
      const line = rawLine.trim();

      if (!line) { flushPara(); i++; continue; }

      // [[code]] / ``` フェンス
      let m = line.match(/^\[\[code([^\]]*)\]\]\s*$/i);
      if (m || line.startsWith("```")) {
        flushPara();
        const type = m ? (parseAttrs(m[1]).attrs.type || "") : line.slice(3).trim();
        const buf = [];
        i++;
        while (i < lines.length) {
          const l = lines[i].replace(/\r$/, "");
          if ((m && /^\[\[\/code\]\]\s*$/i.test(l.trim())) || (!m && l.trim().startsWith("```"))) { i++; break; }
          buf.push(l); i++;
        }
        const lang = /^[A-Za-z0-9_-]+$/.test(type) ? ` class="language-${esc(type)}"` : "";
        html += `<pre class="wiki-code"><code${lang}>${esc(buf.join("\n"))}</code></pre>`;
        continue;
      }
      // [[math]] ブロック
      if (/^\[\[math\]\]/i.test(line)) {
        flushPara();
        const block = consumeBlock("math", "/math");
        if (block) { html += `<div class="math-block">${esc(block.inner.trim())}</div>`; continue; }
      }
      // [[collapsible]]
      if (/^\[\[collapsible(\s|\])/i.test(line)) {
        flushPara();
        const block = consumeBlock("collapsible", "/collapsible");
        if (block) { html += renderCollapsible(block.attrStr, block.inner); continue; }
      }
      // [[tabview]]
      if (/^\[\[tabview(\s|\])/i.test(line)) {
        flushPara();
        const block = consumeBlock("tabview", "/tabview");
        if (block) { html += renderTabview(block.inner); continue; }
      }
      // [[gallery]]
      if (/^\[\[gallery(\s|\])/i.test(line)) {
        flushPara();
        const block = consumeBlock("gallery", "/gallery");
        if (block) { html += renderGallery(block.attrStr, block.inner); continue; }
      }
      // [[bibliography]]
      if (/^\[\[bibliography(\s|\])/i.test(line)) {
        flushPara();
        const block = consumeBlock("bibliography", "/bibliography");
        if (block) { html += renderBibliography(block.attrStr, block.inner); continue; }
      }
      // [[table]]
      if (/^\[\[table(\s|\])/i.test(line)) {
        flushPara();
        const block = consumeBlock("table", "/table");
        if (block) { html += renderWikiTable(block.attrStr, block.inner); continue; }
      }
      // [[iftags]]
      if (/^\[\[iftags(\s|\])/i.test(line)) {
        flushPara();
        const block = consumeBlock("iftags", "/iftags");
        if (block) {
          if (iftagsMatch(block.attrStr)) html += parseBlocks(block.inner, depth);
          continue;
        }
      }
      // [[div]]
      if (/^\[\[div(\s|\])/i.test(line)) {
        flushPara();
        const block = consumeBlock("div", "/div");
        if (block) {
          const { attrs } = parseAttrs(block.attrStr);
          html += `<div${classAttr("wiki-div", attrs.class)}${styleAttr(attrs.style)}>${parseBlocks(block.inner, depth)}</div>`;
          continue;
        }
      }
      // 配置ブロック [[<]] [[>]] [[=]] [[==]]
      m = line.match(/^\[\[(<|>|==|=)\]\]/);
      if (m) {
        flushPara();
        const align = { "<": "left", ">": "right", "=": "center", "==": "justify" }[m[1]];
        const block = consumeBlock(m[1].replace("=", "="), "/" + m[1]);
        if (block) {
          html += `<div class="align-block" style="text-align:${align}">${parseBlocks(block.inner, depth)}</div>`;
          continue;
        }
      }
      // フロート解除 ~~~~
      if (/^~{4,}$/.test(line)) { flushPara(); html += '<div class="clear-float"></div>'; i++; continue; }
      // 水平線 ----
      if (/^-{4,}$/.test(line)) { flushPara(); html += "<hr>"; i++; continue; }
      // 見出し + 〜 ++++++（Wikidot）/ == ==（旧）/ ## （Markdown旧）
      m = rawLine.match(/^(\+{1,6})\s+(.+)$/);
      if (m) {
        flushPara();
        const level = Math.min(6, m[1].length + 1); // + は h2 相当（記事タイトルがh1）
        const id = "toc" + ctx.headings.length;
        ctx.headings.push({ level, text: plainText(m[2]), id });
        html += `<h${level} id="${id}">${inline(m[2].trim())}</h${level}>`;
        i++; continue;
      }
      m = line.match(/^(={2,5})\s*(.+?)\s*\1$/);
      if (m) {
        flushPara();
        const level = Math.min(6, m[1].length + 1);
        const id = "toc" + ctx.headings.length;
        ctx.headings.push({ level, text: plainText(m[2]), id });
        html += `<h${level} id="${id}">${inline(m[2])}</h${level}>`;
        i++; continue;
      }
      m = line.match(/^(#{2,5})\s+(.*)$/);
      if (m) {
        flushPara();
        const level = Math.min(6, m[1].length + 1);
        const id = "toc" + ctx.headings.length;
        ctx.headings.push({ level, text: plainText(m[2]), id });
        html += `<h${level} id="${id}">${inline(m[2])}</h${level}>`;
        i++; continue;
      }
      // 行頭 = 中央寄せ1行
      m = rawLine.match(/^=\s+(.+)$/);
      if (m) {
        flushPara();
        html += `<p class="align-center">${inline(m[1])}</p>`;
        i++; continue;
      }
      // 引用ブロック > （>> ネスト、行末\継続）
      if (/^>/.test(rawLine)) {
        flushPara();
        const buf = [];
        while (i < lines.length && /^>/.test(lines[i].replace(/\r$/, ""))) {
          let l = lines[i].replace(/\r$/, "").replace(/^>\s?/, "");
          if (l.endsWith("\\")) l = l.slice(0, -1);
          buf.push(l);
          i++;
        }
        html += `<blockquote class="wiki-blockquote">${parseBlocks(buf.join("\n"), depth)}</blockquote>`;
        continue;
      }
      // 表 ||…||
      if (/^\|\|/.test(line)) {
        flushPara();
        const rows = [];
        while (i < lines.length && /^\|\|/.test(lines[i].trim())) {
          rows.push(lines[i].trim());
          i++;
        }
        html += renderPipeTable(rows);
        continue;
      }
      // 定義リスト : 用語 : 定義
      if (/^:\s+.+\s:\s+/.test(rawLine) || /^::\s+/.test(rawLine)) {
        flushPara();
        let dl = "<dl>";
        while (i < lines.length) {
          const l = lines[i].replace(/\r$/, "");
          const dm = l.match(/^:\s+(.+?)\s+:\s+(.*)$/);
          const dd = l.match(/^::\s+(.*)$/);
          if (dm) dl += `<dt>${inline(dm[1])}</dt><dd>${inline(dm[2])}</dd>`;
          else if (dd) dl += `<dd>${inline(dd[1])}</dd>`;
          else break;
          i++;
        }
        html += dl + "</dl>";
        continue;
      }
      // リスト（* / #、インデントでネスト、旧 - ・ も可）
      if (/^\s*([*#+]+|[-・])\s+/.test(rawLine) && !/^\*\*/.test(line)) {
        flushPara();
        const items = [];
        while (i < lines.length) {
          const l = lines[i].replace(/\r$/, "");
          const lm = l.match(/^(\s*)(\*+|#+|[-・])\s+(.*)$/);
          if (!lm || /^\*\*/.test(l.trim())) break;
          const indent = lm[1].replace(/\t/g, "  ").length;
          const marker = lm[2];
          const type = marker.startsWith("#") ? "ol" : "ul";
          const level = Math.min(5, indent + (marker.length > 1 && !/[-・]/.test(marker) ? marker.length - 1 : 0));
          items.push({ level, type, text: lm[3] });
          i++;
        }
        html += renderList(items);
        continue;
      }
      // ブロック単独タグ（include / module / toc / image / footnoteblock / 旧ファイル）
      if (/^\[\[(include|module|toc|f[<>]toc|footnoteblock|image|[<>=]image|f[<>]image|ファイル|File|file)\b/i.test(line) &&
          line.endsWith("]]")) {
        flushPara();
        html += inline(line);
        i++; continue;
      }
      // 旧テンプレート複数行 {{警告| … }}
      if (/^\{\{(警告|注意|引用|折りたたみ|危険度)\|/.test(line) && !line.includes("}}")) {
        flushPara();
        const buf = [line];
        i++;
        while (i < lines.length && !lines[i].includes("}}")) { buf.push(lines[i]); i++; }
        if (i < lines.length) { buf.push(lines[i]); i++; }
        html += inline(buf.join("\n"));
        continue;
      }
      // 通常段落
      para.push(rawLine);
      i++;
    }
    flushPara();
    return html;

    function renderList(items) {
      // レベル付き項目からネストした ul/ol を組み立てる
      let out = "";
      const stack = []; // {level, type}
      for (const item of items) {
        while (stack.length && stack[stack.length - 1].level > item.level) {
          out += "</li></" + stack.pop().type + ">";
        }
        if (!stack.length || stack[stack.length - 1].level < item.level) {
          out += "<" + item.type + ">";
          stack.push({ level: item.level, type: item.type });
        } else if (stack[stack.length - 1].type !== item.type) {
          out += "</li></" + stack.pop().type + "><" + item.type + ">";
          stack.push({ level: item.level, type: item.type });
        } else {
          out += "</li>";
        }
        out += "<li>" + inline(item.text);
      }
      while (stack.length) out += "</li></" + stack.pop().type + ">";
      return out;
    }
    function renderPipeTable(rows) {
      const trs = rows.map((row) => {
        const cells = row.split("||").slice(1);
        if (cells.length && cells[cells.length - 1].trim() === "") cells.pop();
        const rendered = [];
        for (const cellRaw of cells) {
          const cell = cellRaw.trim();
          if (cell === "" && rendered.length) {
            rendered[rendered.length - 1].colspan++;
            continue;
          }
          let tag = "td", content = cell, align = "";
          if (content.startsWith("~")) { tag = "th"; content = content.slice(1).trim(); }
          const am = content.match(/^([<>=])\s*(.*)$/);
          if (am) { align = { "<": "left", ">": "right", "=": "center" }[am[1]]; content = am[2]; }
          rendered.push({ tag, content, align, colspan: 1 });
        }
        return "<tr>" + rendered.map((c) =>
          `<${c.tag}${c.colspan > 1 ? ` colspan="${c.colspan}"` : ""}` +
          `${c.align ? ` style="text-align:${c.align}"` : ""}>${inline(c.content)}</${c.tag}>`).join("") + "</tr>";
      }).join("");
      return `<table class="wikidot-table">${trs}</table>`;
    }
    function renderWikiTable(attrStr, inner) {
      const { attrs } = parseAttrs(attrStr);
      const rows = [];
      const rowRe = /\[\[row([^\]]*)\]\]([\s\S]*?)\[\[\/row\]\]/gi;
      let rm;
      while ((rm = rowRe.exec(inner))) {
        const cells = [];
        const cellRe = /\[\[(h?cell)([^\]]*)\]\]([\s\S]*?)\[\[\/\1\]\]/gi;
        let cm;
        while ((cm = cellRe.exec(rm[2]))) {
          const tag = cm[1].toLowerCase() === "hcell" ? "th" : "td";
          const ca = parseAttrs(cm[2]).attrs;
          const colspan = /^\d+$/.test(ca.colspan || "") ? ` colspan="${ca.colspan}"` : "";
          const rowspan = /^\d+$/.test(ca.rowspan || "") ? ` rowspan="${ca.rowspan}"` : "";
          const cellHtml = parseBlocks(cm[3].trim(), depth)
            .replace(/^<p>([\s\S]*)<\/p>$/, (m, inner) => (inner.includes("<p>") ? m : inner));
          cells.push(`<${tag}${colspan}${rowspan}${classAttr("", ca.class)}${styleAttr(ca.style)}>${cellHtml}</${tag}>`);
        }
        const ra = parseAttrs(rm[1]).attrs;
        rows.push(`<tr${classAttr("", ra.class)}${styleAttr(ra.style)}>${cells.join("")}</tr>`);
      }
      if (!rows.length) return esc("[[table]]" + inner + "[[/table]]");
      return `<table${classAttr("wikidot-table", attrs.class)}${styleAttr(attrs.style)}>${rows.join("")}</table>`;
    }
    function renderGallery(attrStr, inner) {
      const { attrs } = parseAttrs(attrStr);
      const size = sanitizeClass(attrs.size || "");
      const figures = [];
      for (const raw of inner.split("\n")) {
        const l = raw.trim();
        if (!l) continue;
        const gm = l.match(/^:\s*(\S+)(?:\s+([\s\S]+))?$/);
        if (gm) {
          const ga = parseAttrs(gm[2] || "").attrs;
          const src = mediaSrc(gm[1]);
          if (!src) continue;
          const caption = ga.caption || ga.alt || "";
          figures.push(`<figure><img src="${esc(src)}" alt="${esc(ga.alt || caption || gm[1])}" loading="lazy">` +
            (caption ? `<figcaption>${inline(caption)}</figcaption>` : "") + "</figure>");
        } else if (/^\[\[(f[<>]|[<>=])?image\s/i.test(l)) {
          figures.push(inline(l));
        }
      }
      return `<div class="wiki-gallery${size ? " gallery-" + size : ""}">${figures.join("")}</div>`;
    }
    function renderBibliography(attrStr, inner) {
      const { attrs } = parseAttrs(attrStr);
      const title = attrs.title || "参考文献";
      const items = [];
      for (const raw of inner.split("\n")) {
        const l = raw.trim();
        const bm = l.match(/^:\s*([^\s:]+)\s*:\s*(.*)$/);
        if (!bm) continue;
        const label = bm[1];
        if (!ctx.bibliography.has(label)) {
          ctx.bibliography.set(label, { num: ++ctx.bibCount, text: bm[2] });
        }
        const entry = ctx.bibliography.get(label);
        items.push(`<li id="bib-${esc(anchorId(label))}">[${entry.num}] ${inline(bm[2])}</li>`);
      }
      return `<div class="bibliography"><b>${esc(title)}</b><ol>${items.join("")}</ol></div>`;
    }
    function renderTabview(inner) {
      const tabs = [];
      const tabRe = /\[\[tab\s+([^\]]+)\]\]([\s\S]*?)\[\[\/tab\]\]/gi;
      let tm;
      while ((tm = tabRe.exec(inner))) tabs.push({ title: tm[1].trim(), body: tm[2] });
      if (!tabs.length) return esc("[[tabview]]" + inner + "[[/tabview]]");
      const id = "tabview-" + (++ctx.tabSeq);
      const buttons = tabs.map((tab, idx) =>
        `<button type="button" class="tab-btn${idx === 0 ? " active" : ""}" data-tab-target="${id}-${idx}" role="tab" aria-selected="${idx === 0}">${inline(tab.title)}</button>`).join("");
      const panels = tabs.map((tab, idx) =>
        `<div class="tab-panel${idx === 0 ? " active" : ""}" id="${id}-${idx}" role="tabpanel">${parseBlocks(tab.body, depth)}</div>`).join("");
      return `<div class="wikidot-tabview" data-tabview><div class="tab-buttons" role="tablist">${buttons}</div>${panels}</div>`;
    }
    function iftagsMatch(attrStr) {
      const tags = new Set(opts.currentPage?.tags || []);
      const tokens = String(attrStr || "").trim().split(/\s+/).filter(Boolean);
      if (!tokens.length) return true;
      return tokens.every((tok) => {
        if (tok.startsWith("-")) return !tags.has(tok.slice(1));
        return tags.has(tok.replace(/^\+/, ""));
      });
    }
  }
}
