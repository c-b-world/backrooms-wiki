// Backrooms Wiki フロントエンド（GitHub Pages 静的構成）
// API（Cloudflare Workers + D1）接続時はAPIデータを表示し、
// 未接続・未設定時は seed-data.js のシード表示にフォールバックする。
import { SEED_PAGES, PAGE_ALIASES } from "./seed-data.js";
import { renderWiki } from "./wiki-syntax.js";

const CONFIG = window.WIKI_CONFIG || { apiBase: "", googleClientId: "" };
const TOKEN_KEY = "backrooms-wiki-session-v1";
const app = document.getElementById("app");
const state = {
  apiOnline: false,
  site: null,
  me: null,
  pages: [],          // 一覧キャッシュ（API or シード）
  pageCache: {},      // slug -> 本文付きページ（[[include]] 用）
  currentPage: null,  // 表示中の記事（[[iftags]] / [[module Rate]] 用）
  filter: { q: "", danger: "すべて", status: "すべて" },
};

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function resolveSlug(slug) { return PAGE_ALIASES[slug] || slug; }
function token() { return localStorage.getItem(TOKEN_KEY) || ""; }
function isMod() { return state.me && (state.me.role === "admin" || state.me.role === "moderator"); }
function isAdmin() { return state.me && state.me.role === "admin"; }
function displayTitle(p) {
  return p.type === "level" && p.structured?.designation
    ? `${p.structured.designation}「${p.title}」` : p.title;
}
function fmtDate(s) {
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? String(s).slice(0, 10)
    : d.toLocaleString("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function ssNumber(p) {
  const m = String(p.structured?.designation || p.slug).match(/(\d+)/);
  return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
}
function sortLevels(pages) {
  return [...pages].sort((a, b) => ssNumber(a) - ssNumber(b) || a.title.localeCompare(b.title, "ja"));
}

// ---- Wiki構文描画（wiki-syntax.js 共有パーサ） ----
function resolvePageTitle(title) {
  const t = String(title).trim();
  const legacy = { "Level 1:47": "level-147-ss", "1:47": "level-147-ss",
    "Level 36.5": "level-365-ss", "Level 人雨": "level-100-ss", "人雨": "level-100-ss" };
  if (legacy[t]) return legacy[t];
  const bySlug = state.pages.find((p) => p.slug === resolveSlug(t.toLowerCase().replace(/\s+/g, "-")));
  if (bySlug) return bySlug.slug;
  const byTitle = state.pages.find((p) => p.title === t || displayTitle(p) === t ||
    p.structured?.designation === t ||
    (p.structured?.designation || "").replace(/^Level\s*/i, "") === t);
  return byTitle ? byTitle.slug : null;
}
function getCachedPage(target) {
  const slug = resolvePageTitle(target) || resolveSlug(String(target).trim().toLowerCase().replace(/\s+/g, "-"));
  if (state.pageCache[slug]) return state.pageCache[slug];
  const listed = state.pages.find((x) => x.slug === slug);
  if (listed && listed.body) return listed;
  const seed = SEED_PAGES.find((x) => x.slug === slug);
  return seed && !state.apiOnline ? seed : null;
}
export function renderMarkdown(src, opts = {}) {
  const currentPage = opts.currentPage || state.currentPage;
  return renderWiki(src, {
    resolvePage: resolvePageTitle,
    mediaUrl: (name) => (CONFIG.apiBase || "").replace(/\/$/, "") + "/media/" + encodeURIComponent(name),
    pages: state.pages,
    currentPage,
    rating: opts.rating || currentPage?.rating || null,
    getPage: getCachedPage,
    resolveUser: (name) => (state.me && state.me.name === name)
      ? { id: state.me.id, name: state.me.name, avatar: state.me.avatar } : null,
    allowModules: opts.allowModules !== false,
  });
}
function paras(s, opts) { return renderMarkdown(s, opts); }
// [[include 他ページ]] の対象本文を事前に取得してキャッシュする（再帰・循環は深さ制限）
async function ensureIncludes(src, depth = 0, seen = new Set()) {
  if (!src || depth > 5) return;
  const targets = [...String(src).matchAll(/\[\[include\s+([^\]|]+?)(?:\s|\||\]\])/g)]
    .map((m) => m[1].trim()).filter((t) => !t.startsWith("component:"));
  for (const t of targets) {
    const slug = resolvePageTitle(t) || resolveSlug(t.toLowerCase().replace(/\s+/g, "-"));
    if (seen.has(slug) || state.pageCache[slug]) continue;
    seen.add(slug);
    try {
      const page = await fetchPage(slug);
      state.pageCache[slug] = page;
      await ensureIncludes(page.body, depth + 1, seen);
    } catch { /* 取得できないincludeは赤リンク表示になる */ }
  }
}

// ---- API ----
async function api(path, { method = "GET", body, timeout = 6000 } = {}) {
  if (!CONFIG.apiBase) throw new Error("API未設定");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(CONFIG.apiBase.replace(/\/$/, "") + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token() ? { Authorization: "Bearer " + token() } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || ("APIエラー (" + res.status + ")"));
    return data;
  } finally { clearTimeout(timer); }
}
function seedAsPages() {
  return SEED_PAGES.map((p) => ({
    ...p, statusLabel: p.statusLabel || "", protected: false, deleted: false,
    createdAt: p.updated, updatedAt: p.updated, seed: true,
  }));
}
async function loadInitial() {
  try {
    const [site, list] = await Promise.all([
      api("/api/site", { timeout: 4000 }),
      api("/api/pages?limit=200", { timeout: 4000 }),
    ]);
    state.site = site;
    state.pages = list.pages;
    state.apiOnline = true;
  } catch {
    state.apiOnline = false;
    state.pages = seedAsPages();
    state.site = { settings: { announcement: "番号が呼ばれても、立たないでください。Level 147-SSの調査は継続中です。" }, adminClaimed: false };
  }
  if (token() && state.apiOnline) {
    try { state.me = (await api("/api/me")).user; }
    catch { localStorage.removeItem(TOKEN_KEY); state.me = null; }
  }
  renderUserBox();
  renderLeftNav();
}
async function refreshPages() {
  if (!state.apiOnline) { state.pages = seedAsPages(); return; }
  try { state.pages = (await api("/api/pages?limit=200")).pages; } catch { /* 維持 */ }
}
function findCached(slug) { return state.pages.find((p) => p.slug === resolveSlug(slug)); }
async function fetchPage(slug) {
  slug = resolveSlug(slug);
  if (state.apiOnline) {
    try { return (await api("/api/pages/" + encodeURIComponent(slug))).page; }
    catch (e) { if (!findCached(slug)) throw e; }
  }
  const p = findCached(slug);
  if (!p) throw new Error("ページが見つかりません");
  return p;
}

// ---- ヘッダー / 左ナビ ----
function renderUserBox() {
  const box = document.getElementById("userBox");
  if (state.me) {
    box.innerHTML = `
      ${state.me.avatar ? `<img src="${esc(state.me.avatar)}" alt="">` : ""}
      <a class="uname" href="#/user/${state.me.id}">${esc(state.me.name || "ユーザー")}</a>
      ${state.me.role !== "editor" ? `<span class="role-badge">${state.me.role === "admin" ? "管理者" : "モデレーター"}</span>` : ""}
      <a class="btn small" href="#/watchlist">ウォッチ</a>
      ${isMod() ? '<a class="btn small" href="#/admin">管理</a>' : ""}
      <button class="btn small" id="logoutBtn" type="button">ログアウト</button>`;
    document.getElementById("logoutBtn").onclick = async () => {
      try { await api("/api/auth/logout", { method: "POST" }); } catch { /* ローカル破棄で十分 */ }
      localStorage.removeItem(TOKEN_KEY);
      state.me = null;
      renderUserBox(); renderLeftNav(); router();
    };
  } else if (!CONFIG.googleClientId) {
    box.innerHTML = `<span class="small" style="color:#cabd7d" title="Google OAuthクライアントIDが未設定です">ログイン設定待ち</span>`;
  } else {
    box.innerHTML = `<a class="btn small primary" href="#/login">Googleでログイン</a>`;
  }
}
function renderLeftNav() {
  const counts = (type) => state.pages.filter((p) => p.type === type).length;
  const cats = [...new Set(state.pages.flatMap((p) => p.categories || []))]
    .filter((c) => !["階層", "実体", "オブジェクト", "探索ログ"].includes(c));
  document.getElementById("leftNav").innerHTML = `
    <h3>カテゴリ</h3>
    <a href="#/">トップページ</a>
    <a href="#/levels">階層（${counts("level")}）</a>
    <a href="#/entities">実体（${counts("entity")}）</a>
    <a href="#/objects">オブジェクト（${counts("object")}）</a>
    <a href="#/logs">探索ログ（${counts("log")}）</a>
    ${cats.map((c) => `<a href="#/category/${encodeURIComponent(c)}">${esc(c)}</a>`).join("")}
    <h3>コミュニティ</h3>
    <a href="#/recent">最近の更新</a>
    <a href="#/new">新規ページ作成</a>
    <a href="#/media">メディアライブラリ</a>
    <a href="#/guide">書き方ガイド</a>
    <a href="#/syntax">構文ヘルプ</a>
    ${state.me && state.site && !state.site.adminClaimed ? '<a href="#/claim">管理者セットアップ</a>' : ""}
    ${isMod() ? '<a href="#/admin">管理ダッシュボード</a>' : ""}
    <h3>サイト</h3>
    <a href="#/privacy">プライバシーポリシー</a>
    <a href="#/terms">利用規約</a>
    <p class="api-note">${state.apiOnline ? "API接続中" : "API未接続：シード表示（閲覧のみ）"}</p>`;
}
function apiNote() {
  return state.apiOnline ? "" :
    `<p class="api-note">※ API未接続のため、シード記事の閲覧のみできます。編集・コメント・ログインはAPI公開後に有効になります。</p>`;
}
function badges(p) {
  const s = p.structured || {};
  const dangerClass = /Class [45]/.test(s.danger || "") ? "red" : /Class [01]/.test(s.danger || "") ? "green" : "";
  return `<div class="badges">
    ${s.danger ? `<span class="badge ${dangerClass}">${esc(s.danger)}</span>` : ""}
    ${p.statusLabel ? `<span class="badge">${esc(p.statusLabel)}</span>` : ""}
    ${p.status === "draft" ? '<span class="badge red">下書き</span>' : ""}
    ${p.protected ? '<span class="badge">🔒 保護中</span>' : ""}
    ${s.entitiesPresent ? `<span class="badge">実体：${esc(s.entitiesPresent)}</span>` : ""}
  </div>`;
}
function pageCard(p) {
  const s = p.structured || {};
  const thumb = p.type === "level"
    ? `<span>LEVEL</span><b>${esc((s.designation || p.slug).replace(/^Level\s*/i, ""))}</b><span>${esc(p.statusLabel || "")}</span>`
    : `<span>${esc({ entity: "ENTITY", object: "OBJECT", log: "LOG", general: "PAGE" }[p.type] || "PAGE")}</span><b>${esc(p.title.slice(0, 6))}</b>`;
  return `<a class="level-card" href="#/wiki/${encodeURIComponent(p.slug)}">
    <div class="level-thumb">${thumb}</div>
    <div><h3>${esc(displayTitle(p))}</h3><p>${esc(p.summary || "")}</p>${badges(p)}
    <p class="small muted">最終更新：${esc(fmtDate(p.updatedAt))}　タグ：${esc((p.tags || []).join(", ") || "なし")}${p.ratingScore ? `　評価：${p.ratingScore > 0 ? "+" : ""}${p.ratingScore}` : ""}</p></div></a>`;
}
function personSVG() {
  return `<div class="person" aria-hidden="true"><svg viewBox="0 0 48 64"><circle cx="24" cy="10" r="8" fill="#24231a"/><path d="M14 22h20v18H14zM14 40h20l4 14h-9l-5-10-5 10h-9z" fill="#24231a"/></svg><div class="chair"></div></div>`;
}
function tabs(slug, active) {
  const items = [["wiki", "閲覧"], ["edit", "編集"], ["history", "履歴"], ["talk", "トーク"]];
  return `<nav class="tabs" aria-label="記事タブ">${items.map(([k, label]) =>
    `<a href="#/${k}/${encodeURIComponent(slug)}" class="${k === active ? "active" : ""}">${label}</a>`).join("")}</nav>`;
}
function errorBox(e) {
  return `<section class="empty"><h1>エラー</h1><p>${esc(e.message || e)}</p><p><a class="btn" href="#/">トップへ戻る</a></p></section>`;
}
function requireLoginView(action) {
  return `<section class="empty"><h1>ログインが必要です</h1>
    <p>${esc(action)}にはGoogleログインが必要です。</p>
    ${CONFIG.googleClientId ? '<p><a class="btn primary" href="#/login">Googleでログイン</a></p>'
      : '<p class="muted">ログイン機能は現在「設定待ち」です（Google OAuthクライアントID未設定）。</p>'}
  </section>`;
}

// ---- トップ / 一覧 ----
function renderHome() {
  const levels = sortLevels(state.pages.filter((p) => p.type === "level"));
  const featured = levels.find((p) => p.slug === "level-147-ss") || levels[0];
  const announcement = state.site?.settings?.announcement || "";
  app.innerHTML = `
  ${announcement ? `<div class="announce">📢 ${esc(announcement)}</div>` : ""}
  <section class="hero">
    <div class="clock">1:47</div>
    <div class="stamp">REC ● 2003.08.14 AM 1:47　／　ORIGINAL LEVEL ARCHIVE</div>
    <h1>入ってはいけない<br>場所の記録。</h1>
    <p class="lead">オリジナルBackrooms階層のためのWiki。このWikiの階層は <b>Level XXX-SS</b> 形式のSS系階層として記録されます。待合室、保健室への廊下、人が降る駅のホーム。</p>
    <div class="hero-actions">
      ${featured ? `<a class="btn primary" href="#/wiki/${encodeURIComponent(featured.slug)}">注目の階層を読む</a>` : ""}
      <a class="btn" href="#/new">＋ 新規ページを作る</a>
      <a class="btn" href="#/guide">書き方ガイド</a>
    </div>
    <div class="waiting"><div class="chair-row">${personSVG().repeat(7)}</div></div>
  </section>
  ${apiNote()}
  <div class="grid">
    <section class="card"><h2>階層一覧（XXX-SS順）</h2>
      <div class="level-list">${levels.map(pageCard).join("") || '<p class="muted">まだ階層がありません。</p>'}</div>
    </section>
    <aside>
      <section class="card"><h2>最近の更新</h2><div id="recentBox"><p class="muted small">読み込み中…</p></div>
        <p><a href="#/recent">すべて見る</a></p></section>
      <section class="card" style="margin-top:18px"><h2>カテゴリ</h2>
        <ul class="side-list">
          <li><a href="#/levels">階層</a></li><li><a href="#/entities">実体</a></li>
          <li><a href="#/objects">オブジェクト</a></li><li><a href="#/logs">探索ログ</a></li>
        </ul></section>
    </aside>
  </div>`;
  loadRecentInto(document.getElementById("recentBox"), 5);
}
async function loadRecentInto(el, limit = 100) {
  if (!el) return;
  if (state.apiOnline) {
    try {
      const { recent } = await api("/api/recent");
      el.innerHTML = recent.length ? `<ul class="side-list">${recent.slice(0, limit).map((r) =>
        `<li><a href="#/wiki/${encodeURIComponent(r.page.slug)}">${esc(r.page.title)}</a><br>
         <span class="small muted">${esc(fmtDate(r.createdAt))}・${esc(r.editor?.name || "シード")}・${esc(r.summary || "")}</span></li>`).join("")}</ul>`
        : '<p class="muted">まだ更新がありません。</p>';
      return;
    } catch { /* フォールバック */ }
  }
  const sorted = [...state.pages].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  el.innerHTML = `<ul class="side-list">${sorted.slice(0, limit).map((p) =>
    `<li><a href="#/wiki/${encodeURIComponent(p.slug)}">${esc(displayTitle(p))}</a><br>
     <span class="small muted">${esc(fmtDate(p.updatedAt))}</span></li>`).join("")}</ul>`;
}
function renderList({ title, lead, pages }) {
  app.innerHTML = `<section class="card"><p class="kicker">CATEGORY</p>
    <h1 style="margin:0 0 6px">${esc(title)}</h1><p class="muted">${esc(lead)}</p>${apiNote()}
    <div class="level-list">${pages.length ? pages.map(pageCard).join("")
      : '<div class="empty"><b>該当するページがありません。</b><p><a class="btn primary" href="#/new">新規ページを作る</a></p></div>'}</div></section>`;
}
async function renderSearch(q) {
  let pages;
  if (state.apiOnline) {
    try { pages = (await api("/api/pages?limit=200&q=" + encodeURIComponent(q))).pages; }
    catch { pages = null; }
  }
  if (!pages) {
    const needle = q.toLowerCase();
    pages = state.pages.filter((p) => JSON.stringify(p).toLowerCase().includes(needle));
  }
  renderList({ title: `「${q}」の検索結果`, lead: `${pages.length}件見つかりました。`, pages: sortLevels(pages) });
}
async function renderRecent() {
  app.innerHTML = `<section class="card"><p class="kicker">RECENT CHANGES</p>
    <h1 style="margin:0 0 6px">最近の更新</h1>${apiNote()}<div id="recentBox"></div></section>`;
  loadRecentInto(document.getElementById("recentBox"), 100);
}

// ---- 記事 ----
function infobox(p) {
  const s = p.structured || {};
  const rows = p.type === "level"
    ? [["階層番号", s.designation], ["生存難易度", s.danger], ["安全性", s.safety],
       ["実体の有無", s.entitiesPresent], ["推奨人数", s.recommended]]
    : [["種別", { entity: "実体", object: "オブジェクト", log: "探索ログ", general: "一般" }[p.type]],
       ["出現・発見階層", s.level], ["危険度", s.danger]];
  rows.push(["状態", p.statusLabel || (p.status === "draft" ? "下書き" : "公開記事")],
            ["最終更新", fmtDate(p.updatedAt)]);
  const cover = s.coverImage
    ? (/^https:\/\//.test(s.coverImage) ? s.coverImage
       : (CONFIG.apiBase || "").replace(/\/$/, "") + "/media/" + encodeURIComponent(s.coverImage))
    : "";
  return `<aside class="infobox" aria-label="ページ情報">
    ${cover ? `<img class="cover" src="${esc(cover)}" alt="">` : ""}
    <div class="visual"><span>${p.type === "level" ? "LEVEL" : esc(p.type.toUpperCase())}</span>
      <b>${esc(p.type === "level" ? (s.designation || "").replace(/^Level\s*/i, "") : p.title)}</b>
      <span>${esc(p.title)}</span></div>
    <table>${rows.filter(([, v]) => v).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
  </aside>`;
}
function levelSections(p) {
  const s = p.structured || {};
  const sec = (id, title, body) => body ? `<h2 id="${id}">${title}</h2>${paras(body)}` : "";
  return `
    ${sec("sec-desc", "概要", s.description)}
    ${sec("sec-prop", "性質", s.properties)}
    ${sec("sec-ent", "実体", s.entities)}
    ${sec("sec-in", "入口", s.entrances)}
    ${sec("sec-out", "出口", s.exits)}
    ${s.donts ? `<h2 id="sec-dont">してはいけないこと</h2><div class="notice">${paras(s.donts)}</div>` : ""}
    ${s.log ? `<h2 id="sec-log">探索ログ</h2><blockquote class="log">${esc(s.log)}</blockquote>` : ""}`;
}
async function renderArticle(slug, anchor = "") {
  let p;
  try { p = await fetchPage(slug); } catch (e) { app.innerHTML = errorBox(e); return; }
  state.currentPage = p;
  state.pageCache[p.slug] = p;
  await ensureIncludes(p.body);
  document.title = `${displayTitle(p)} | BACKROOMS WIKI`;
  const related = state.pages.filter((x) => x.slug !== p.slug &&
    (x.categories || []).some((c) => (p.categories || []).includes(c))).slice(0, 5);
  app.innerHTML = `<article class="article">
    <p class="kicker">${esc(p.type.toUpperCase())} ／ ${esc(p.statusLabel || p.status)}</p>
    <h1>${esc(displayTitle(p))}</h1>
    <p class="muted">最終更新：${esc(fmtDate(p.updatedAt))}</p>
    ${badges(p)}${apiNote()}
    ${tabs(p.slug, "wiki")}
    <div class="toolbar">
      ${state.me && state.apiOnline ? `
        <button class="btn small" id="watchBtn" type="button">${p.watching ? "★ ウォッチ中" : "☆ ウォッチ"}</button>
        <button class="btn small" id="reportBtn" type="button">通報</button>` : ""}
      <button class="btn small" id="copyMd" type="button">ソースをコピー</button>
    </div>
    <p style="font-size:17px"><b>${esc(p.summary || "")}</b></p>
    <div class="article-grid">
      <div class="md">
        ${p.body ? paras(p.body, { currentPage: p })
          : (p.type === "level" ? levelSections(p) : "")}
        <div class="catlinks">
          カテゴリ：${(p.categories || []).map((c) => `<a href="#/category/${encodeURIComponent(c)}">${esc(c)}</a>`).join("、") || "なし"}
          <br>タグ：${(p.tags || []).map((t) => `<a href="#/tag/${encodeURIComponent(t)}">${esc(t)}</a>`).join("、") || "なし"}
        </div>
      </div>
      <div>${infobox(p)}
        ${related.length ? `<section class="card" style="margin-top:16px"><h2>関連ページ</h2>
          <ul class="side-list">${related.map((r) => `<li><a href="#/wiki/${encodeURIComponent(r.slug)}">${esc(displayTitle(r))}</a></li>`).join("")}</ul></section>` : ""}
      </div>
    </div>
  </article>`;
  const watchBtn = document.getElementById("watchBtn");
  if (watchBtn) watchBtn.onclick = async () => {
    try {
      const r = await api("/api/watchlist/" + encodeURIComponent(p.slug),
        { method: p.watching ? "DELETE" : "POST" });
      p.watching = r.watching;
      watchBtn.textContent = p.watching ? "★ ウォッチ中" : "☆ ウォッチ";
    } catch (e) { alert(e.message); }
  };
  const reportBtn = document.getElementById("reportBtn");
  if (reportBtn) reportBtn.onclick = async () => {
    const reason = prompt("通報理由を入力してください");
    if (!reason) return;
    try {
      await api("/api/reports", { method: "POST", body: { targetType: "page", targetId: p.slug, reason } });
      alert("通報を受け付けました");
    } catch (e) { alert(e.message); }
  };
  if (anchor) {
    const el = document.getElementById(anchor);
    if (el) el.scrollIntoView();
  }
  document.getElementById("copyMd").onclick = async (e) => {
    const s = p.structured || {};
    const md = p.body || (`# ${displayTitle(p)}\n\n${p.summary || ""}\n` +
      (p.type === "level" ? `\n+ 概要\n${s.description || ""}\n\n+ 性質\n${s.properties || ""}\n\n+ 実体\n${s.entities || ""}\n\n+ 入口\n${s.entrances || ""}\n\n+ 出口\n${s.exits || ""}\n\n+ してはいけないこと\n${s.donts || ""}\n\n+ 探索ログ\n${s.log || ""}\n` : ""));
    try { await navigator.clipboard.writeText(md); e.target.textContent = "コピーしました"; }
    catch { e.target.textContent = "コピーできませんでした"; }
  };
}

// ---- トーク（コメント） ----
async function renderTalk(slug) {
  let p;
  try { p = await fetchPage(slug); } catch (e) { app.innerHTML = errorBox(e); return; }
  let commentsHtml = '<p class="muted">API未接続のためコメントは表示できません。</p>';
  if (state.apiOnline) {
    try {
      const { comments } = await api("/api/comments?page=" + encodeURIComponent(p.slug));
      commentsHtml = comments.length ? comments.map((c) => `
        <div class="comment">
          ${c.author.avatar ? `<img src="${esc(c.author.avatar)}" alt="">` : `<div class="avatar-fallback">${esc((c.author.name || "?").slice(0, 1))}</div>`}
          <div><b><a href="#/user/${c.author.id}">${esc(c.author.name)}</a></b>
            ${c.author.role !== "editor" ? `<span class="role-badge">${c.author.role === "admin" ? "管理者" : "モデレーター"}</span>` : ""}
            <span class="small muted">${esc(fmtDate(c.createdAt))}</span>
            <div class="md">${paras(c.body, { currentPage: p, allowModules: false })}</div>
            ${state.me && (state.me.id === c.author.id || isMod())
              ? `<button class="btn small danger" data-del-comment="${c.id}" type="button">削除</button>
                 <button class="btn small" data-report-comment="${c.id}" type="button">通報</button>` : ""}
          </div>
        </div>`).join("") : '<p class="muted">まだコメントがありません。</p>';
    } catch (e) { commentsHtml = `<p class="muted">${esc(e.message)}</p>`; }
  }
  const commentsClosed = state.site?.settings?.comments_closed && !isMod();
  app.innerHTML = `<article class="article">
    <p class="kicker">TALK</p><h1>${esc(displayTitle(p))} のトーク</h1>
    ${tabs(p.slug, "talk")}${apiNote()}
    <div style="margin-top:14px">${commentsHtml}</div>
    ${state.me && state.apiOnline
      ? (commentsClosed ? '<div class="notice">現在、コメントは停止されています。</div>' : `
        <form id="commentForm" style="margin-top:18px">
          <div class="field"><label for="commentBody">コメントを書く</label>
          <textarea id="commentBody" maxlength="4000" required placeholder="この記事についての議論・感想・修正提案など"></textarea></div>
          <div class="toolbar"><button class="btn primary" type="submit">投稿する</button></div>
          <p class="small muted" id="commentMsg" role="status"></p>
        </form>`)
      : requireLoginView("コメント")}
  </article>`;
  document.querySelectorAll("[data-del-comment]").forEach((b) => b.onclick = async () => {
    if (!confirm("このコメントを削除しますか？")) return;
    try { await api("/api/comments/" + b.dataset.delComment, { method: "DELETE" }); renderTalk(slug); }
    catch (e) { alert(e.message); }
  });
  document.querySelectorAll("[data-report-comment]").forEach((b) => b.onclick = async () => {
    const reason = prompt("通報理由を入力してください");
    if (!reason) return;
    try {
      await api("/api/reports", { method: "POST", body: { targetType: "comment", targetId: b.dataset.reportComment, reason } });
      alert("通報を受け付けました");
    } catch (e) { alert(e.message); }
  });
  const form = document.getElementById("commentForm");
  if (form) form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/comments", { method: "POST", body: { page: p.slug, body: document.getElementById("commentBody").value } });
      renderTalk(slug);
    } catch (err) { document.getElementById("commentMsg").textContent = err.message; }
  };
}

// ---- 履歴 ----
async function renderHistory(slug) {
  let p;
  try { p = await fetchPage(slug); } catch (e) { app.innerHTML = errorBox(e); return; }
  let body = '<p class="muted">API未接続のため履歴は表示できません。</p>';
  if (state.apiOnline) {
    try {
      const { revisions } = await api("/api/pages/" + encodeURIComponent(p.slug) + "/revisions");
      body = revisions.length ? `<table class="admin"><thead><tr><th>日時</th><th>編集者</th><th>概要</th><th></th></tr></thead>
        <tbody>${revisions.map((r) => `<tr>
          <td>${esc(fmtDate(r.createdAt))}</td>
          <td>${r.editor ? `<a href="#/user/${r.editor.id}">${esc(r.editor.name)}</a>` : "シード"}</td>
          <td>${esc(r.summary || "")}</td>
          <td><a class="btn small" href="#/revision/${encodeURIComponent(p.slug)}/${r.id}">旧版を見る</a>
          ${state.me ? `<button class="btn small" data-revert="${r.id}" type="button">この版へ差し戻し</button>` : ""}</td>
        </tr>`).join("")}</tbody></table>` : '<p class="muted">履歴がありません。</p>';
    } catch (e) { body = `<p class="muted">${esc(e.message)}</p>`; }
  }
  app.innerHTML = `<article class="article"><p class="kicker">HISTORY</p>
    <h1>${esc(displayTitle(p))} の履歴</h1>${tabs(p.slug, "history")}${apiNote()}
    <div style="margin-top:14px">${body}</div></article>`;
  document.querySelectorAll("[data-revert]").forEach((b) => b.onclick = async () => {
    if (!confirm("この版へ差し戻しますか？（現在の版も履歴に残ります）")) return;
    try {
      await api("/api/pages/" + encodeURIComponent(p.slug) + "/revert",
        { method: "POST", body: { revisionId: Number(b.dataset.revert) } });
      await refreshPages();
      location.hash = "#/wiki/" + encodeURIComponent(p.slug);
    } catch (e) { alert(e.message); }
  });
}
async function renderRevision(slug, revisionId) {
  if (!state.apiOnline) { app.innerHTML = errorBox(new Error("API未接続のため旧版は表示できません")); return; }
  try {
    const { revision } = await api(`/api/pages/${encodeURIComponent(resolveSlug(slug))}/revisions/${revisionId}`);
    const s = revision.snapshot;
    const p = { ...s, slug: resolveSlug(slug), updatedAt: revision.createdAt };
    app.innerHTML = `<article class="article"><p class="kicker">OLD REVISION #${revision.id}</p>
      <h1>${esc(displayTitle(p))}</h1>
      <div class="notice">これは ${esc(fmtDate(revision.createdAt))} 時点の旧版です。概要：${esc(revision.summary || "")}</div>
      ${tabs(p.slug, "history")}
      <p><b>${esc(p.summary || "")}</b></p>
      <div class="md">${p.body ? paras(p.body, { currentPage: p }) : (p.type === "level" ? levelSections(p) : "")}</div>
      </article>`;
  } catch (e) { app.innerHTML = errorBox(e); }
}

// ---- 編集 / 新規作成 ----
function suggestSsNumber() {
  const used = new Set(state.pages.filter((p) => p.type === "level").map(ssNumber));
  for (let n = 1; n < 10000; n++) if (!used.has(n)) return n;
  return 9999;
}
const LEVEL_FIELDS = [
  ["designation", "階層番号（Level XXX-SS 形式）", "例: Level 147-SS"],
  ["danger", "生存難易度", "Class 0〜Class 5"],
  ["safety", "安全性", "安全／不安定／危険"],
  ["entitiesPresent", "実体の有無", "なし／少数／多数／不明"],
  ["recommended", "推奨人数", "1人／行かないこと 等"],
];
const LEVEL_TEXT_FIELDS = [
  ["description", "概要"], ["properties", "性質（1行1項目）"], ["entities", "実体"],
  ["entrances", "入口"], ["exits", "出口"], ["donts", "してはいけないこと"], ["log", "探索ログ"],
];
async function renderEdit(slug, presetType, presetTitle) {
  const isNew = !slug;
  if (!state.apiOnline) {
    app.innerHTML = `<section class="empty"><h1>API未接続です</h1>
      <p>編集・新規作成はAPI公開後に有効になります。今は記事の閲覧ができます。</p>
      <p><a class="btn" href="#/">トップへ戻る</a></p></section>`;
    return;
  }
  if (!state.me) { app.innerHTML = requireLoginView(isNew ? "新規作成" : "編集"); return; }
  let p = null;
  if (!isNew) {
    try { p = await fetchPage(slug); } catch (e) { app.innerHTML = errorBox(e); return; }
  }
  const type = p?.type || presetType || "level";
  const s = p?.structured || {};
  const suggested = suggestSsNumber();
  const v = {
    slug: p?.slug || (type === "level" ? `level-${suggested}-ss` : ""),
    title: p?.title || presetTitle || "", summary: p?.summary || "", body: p?.body || "",
    status: p?.status || "published", statusLabel: p?.statusLabel || "",
    tags: (p?.tags || []).join(", "), categories: (p?.categories || []).join(", "),
  };
  app.innerHTML = `<section class="card">
    <p class="kicker">${isNew ? "NEW PAGE" : "EDIT PAGE"}</p>
    <h1 style="margin:0 0 6px">${isNew ? "新規ページを作る" : "「" + esc(displayTitle(p)) + "」を編集"}</h1>
    ${!isNew ? tabs(p.slug, "edit") : ""}
    <p class="muted">このWikiの階層は <b>Level XXX-SS</b> 形式のSS系階層として記録します。未使用の番号候補: <b>Level ${suggested}-SS</b>（重複は保存時にチェックされます）。本文はWikidot構文（+ 見出し、**太字**、//斜体//、[[[ページ名]]]内部リンク、[[toc]]、[[module Rate]]等）が使えます。本文を書いた場合は本文が優先表示され、構造化フィールドは情報ボックス用メタデータとして使われます。</p>
    <form id="editForm" class="form" style="margin-top:16px">
      <div class="field"><label for="f-type">種別</label>
        <select id="f-type" name="type" ${!isNew ? "disabled" : ""}>
          ${[["level", "階層"], ["entity", "実体"], ["object", "オブジェクト"], ["log", "探索ログ"], ["general", "一般"]]
            .map(([k, label]) => `<option value="${k}" ${type === k ? "selected" : ""}>${label}</option>`).join("")}
        </select></div>
      <div class="field"><label for="f-slug">スラッグ（URL）</label>
        <input id="f-slug" name="slug" value="${esc(v.slug)}" ${!isNew ? "disabled" : ""} required
          placeholder="level-${suggested}-ss" pattern="[a-z0-9][a-z0-9-]*">
        <span class="hint">小文字英数字とハイフン。階層は level-番号-ss 形式が標準です。</span></div>
      <div class="field"><label for="f-title">タイトル</label>
        <input id="f-title" name="title" value="${esc(v.title)}" required maxlength="200"></div>
      <div class="field"><label for="f-status">状態</label>
        <select id="f-status" name="status">
          <option value="published" ${v.status === "published" ? "selected" : ""}>公開記事</option>
          <option value="draft" ${v.status === "draft" ? "selected" : ""}>下書き（自分だけ見える）</option>
        </select></div>
      <div class="field full"><label for="f-summary">要約</label>
        <textarea id="f-summary" name="summary" maxlength="1000" style="min-height:64px">${esc(v.summary)}</textarea></div>
      <div id="structuredFields" class="field full" style="display:grid;grid-template-columns:1fr 1fr;gap:15px"></div>
      <div class="field full"><label for="f-body">本文（Wikidot構文）</label>
        <textarea id="f-body" name="body" style="min-height:180px" placeholder="[[module Rate]]&#10;[[toc]]&#10;+ 概要&#10;本文… [[[147-SS|待合室]]] のように内部リンクも書けます">${esc(v.body)}</textarea></div>
      <div class="field"><label for="f-tags">タグ（カンマ区切り）</label>
        <input id="f-tags" name="tags" value="${esc(v.tags)}"></div>
      <div class="field"><label for="f-categories">カテゴリ（カンマ区切り）</label>
        <input id="f-categories" name="categories" value="${esc(v.categories)}"></div>
      <div class="field"><label for="f-statusLabel">状態ラベル</label>
        <input id="f-statusLabel" name="statusLabel" value="${esc(v.statusLabel)}" placeholder="下書き／要調査 等"></div>
      <div class="field"><label for="f-editSummary">編集概要</label>
        <input id="f-editSummary" name="editSummary" maxlength="300" placeholder="何を変えたか"></div>
      <div class="field"><label for="f-coverImage">カバー画像（ファイル名）</label>
        <input id="f-coverImage" name="coverImage" list="mediaNames" value="${esc(s.coverImage || "")}" placeholder="例: 待合室.jpg">
        <datalist id="mediaNames"></datalist>
        <span class="hint">メディアライブラリのファイル名、または https の画像URL</span></div>
      <div class="field full">
        <label>画像アップロード</label>
        <div class="dropzone" id="dropzone">
          <p style="margin:4px 0">ここに画像をドラッグ＆ドロップ、または貼り付け（Ctrl+V）</p>
          <input type="file" id="mediaFile" accept="image/jpeg,image/png,image/webp,image/gif,image/avif">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;text-align:left">
            <input id="mediaDesc" placeholder="説明（キャプション）" maxlength="1000">
            <input id="mediaLicense" placeholder="ライセンス／出典メモ" maxlength="500">
          </div>
          <label class="small" style="display:block;margin-top:8px;text-align:left">
            <input type="checkbox" id="mediaReencode" checked>
            アップロード前に再エンコードしてEXIF等のメタデータ（位置情報など）を落とす（JPEG/PNG/WebP）
          </label>
          <p class="small muted" style="text-align:left">注意：画像には撮影場所などのEXIF情報が含まれる場合があります。再エンコードを切る場合はご注意ください。形式はJPEG/PNG/WebP/GIF/AVIFのみ（SVG不可）、最大5MB。</p>
          <p class="small" id="uploadMsg" role="status"></p>
        </div>
      </div>
      <div class="field full">
        <label>Wiki構文ツールバー</label>
        <div class="toolbar-wiki" id="wikiToolbar">
          <button class="btn small" type="button" data-insert="+ 見出し\n">見出し</button>
          <button class="btn small" type="button" data-insert="**太字**">太字</button>
          <button class="btn small" type="button" data-insert="//斜体//">斜体</button>
          <button class="btn small" type="button" data-insert="__下線__">下線</button>
          <button class="btn small" type="button" data-insert="--取り消し--">取消</button>
          <button class="btn small" type="button" data-insert="[[[147-SS|表示名]]]">内部リンク</button>
          <button class="btn small" type="button" data-insert="[[image ファイル名.jpg width=&quot;300px&quot; alt=&quot;説明&quot;]]\n">画像</button>
          <button class="btn small" type="button" data-insert="[[include component:image-block |name=ファイル名.jpg |caption=キャプション |width=300px |align=right]]\n">image-block</button>
          <button class="btn small" type="button" data-insert="[[include component:warning |title=⚠ 警告 |body=本文]]\n">警告</button>
          <button class="btn small" type="button" data-insert="[[include component:level-class |class=Class 2 |safety=不安定 |entities=あり]]\n">危険度</button>
          <button class="btn small" type="button" data-insert="[[collapsible show=&quot;+ 開く&quot; hide=&quot;- 閉じる&quot;]]\n本文\n[[/collapsible]]\n">折りたたみ</button>
          <button class="btn small" type="button" data-insert="[[tabview]]\n[[tab 入口]]\n本文\n[[/tab]]\n[[tab 出口]]\n本文\n[[/tab]]\n[[/tabview]]\n">タブ</button>
          <button class="btn small" type="button" data-insert="[[footnote]]脚注[[/footnote]]">脚注</button>
          <button class="btn small" type="button" data-insert="[[toc]]\n">目次</button>
          <button class="btn small" type="button" data-insert="[[module Rate]]\n">評価</button>
          <button class="btn small" type="button" data-insert="||~ 見出し || 見出し ||\n|| セル || セル ||\n">表</button>
          <button class="btn small" type="button" data-insert="> 引用文\n">引用</button>
          <button class="btn small" type="button" data-insert="* 箇条書き\n">リスト</button>
          <button class="btn small" type="button" data-insert="[[div class=&quot;notice&quot;]]\n本文\n[[/div]]\n">div</button>
          <a class="btn small" href="#/syntax" target="_blank" rel="noopener">構文ヘルプ</a>
        </div>
        <div id="suggestBox"></div>
        <label style="margin-top:10px">プレビュー（本文）</label>
        <div class="preview-box md" id="editPreview"></div>
      </div>
      <div class="field full"><div class="toolbar">
        <button class="btn primary" type="submit">保存する</button>
        <a class="btn" href="${isNew ? "#/" : "#/wiki/" + encodeURIComponent(p.slug)}">キャンセル</a>
      </div><p class="small" id="editMsg" role="status" style="color:var(--danger)"></p></div>
    </form></section>`;

  const structuredBox = document.getElementById("structuredFields");
  function renderStructured() {
    const t = document.getElementById("f-type").value;
    if (t === "level") {
      structuredBox.innerHTML =
        LEVEL_FIELDS.map(([k, label, hint]) => `<div class="field"><label for="s-${k}">${label}</label>
          <input id="s-${k}" data-structured="${k}" value="${esc(s[k] || (k === "designation" && isNew ? `Level ${suggested}-SS` : ""))}" placeholder="${esc(hint)}"></div>`).join("") +
        LEVEL_TEXT_FIELDS.map(([k, label]) => `<div class="field" style="grid-column:1/-1"><label for="s-${k}">${label}</label>
          <textarea id="s-${k}" data-structured="${k}">${esc(s[k] || "")}</textarea></div>`).join("");
    } else if (t === "entity" || t === "object" || t === "log") {
      structuredBox.innerHTML = `
        <div class="field"><label for="s-level">出現・発見階層</label>
          <input id="s-level" data-structured="level" value="${esc(s.level || "")}" placeholder="Level 147-SS"></div>
        ${t === "entity" ? `<div class="field"><label for="s-danger">危険度</label>
          <input id="s-danger" data-structured="danger" value="${esc(s.danger || "")}" placeholder="低／中／高／不明"></div>` : ""}`;
    } else structuredBox.innerHTML = "";
  }
  renderStructured();
  document.getElementById("f-type").addEventListener("change", renderStructured);
  setupEditorExtras(p);

  document.getElementById("editForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const structured = {};
    document.querySelectorAll("[data-structured]").forEach((el) => { structured[el.dataset.structured] = el.value.trim(); });
    structured.coverImage = document.getElementById("f-coverImage").value.trim();
    if (!structured.coverImage) delete structured.coverImage;
    const payload = {
      type: document.getElementById("f-type").value,
      title: fd.get("title"), summary: fd.get("summary"), body: fd.get("body"),
      status: fd.get("status"), statusLabel: fd.get("statusLabel"),
      tags: fd.get("tags"), categories: fd.get("categories"),
      structured, editSummary: fd.get("editSummary"),
    };
    try {
      let saved;
      if (isNew) {
        payload.slug = fd.get("slug");
        saved = (await api("/api/pages", { method: "POST", body: payload })).page;
      } else {
        saved = (await api("/api/pages/" + encodeURIComponent(p.slug), { method: "PUT", body: payload })).page;
      }
      await refreshPages(); renderLeftNav();
      location.hash = "#/wiki/" + encodeURIComponent(saved.slug);
    } catch (err) {
      document.getElementById("editMsg").textContent = err.message;
    }
  };
}

// ---- ログイン / 管理者claim ----
function renderLogin() {
  if (state.me) {
    app.innerHTML = `<section class="empty"><h1>ログイン中です</h1>
      <p>${esc(state.me.name)}（${esc(state.me.role)}）としてログインしています。</p>
      <p><a class="btn primary" href="#/user/${state.me.id}">自分のユーザーページ</a></p></section>`;
    return;
  }
  app.innerHTML = `<section class="card" style="max-width:560px;margin:auto">
    <p class="kicker">LOGIN</p><h1 style="margin:0 0 8px">Googleでログイン</h1>
    <p>ログインすると、記事の編集・コメント・ウォッチリストが使えるようになります。取得する情報は名前・メールアドレス・アイコンのみです（<a href="#/privacy">プライバシーポリシー</a>）。</p>
    ${!state.apiOnline ? '<div class="notice">API未接続のため、現在ログインできません。</div>' : ""}
    ${CONFIG.googleClientId
      ? '<div id="googleBtn" style="margin:18px 0"></div><p class="small muted" id="loginMsg" role="status"></p>'
      : '<div class="notice">ログイン機能は現在「設定待ち」です（Google OAuthクライアントIDが未設定）。閲覧はそのままできます。</div>'}
  </section>`;
  if (CONFIG.googleClientId && state.apiOnline) initGoogleButton();
}
function initGoogleButton() {
  const render = () => {
    if (!window.google?.accounts?.id) { setTimeout(render, 300); return; }
    window.google.accounts.id.initialize({
      client_id: CONFIG.googleClientId,
      callback: async (resp) => {
        const msg = document.getElementById("loginMsg");
        try {
          const r = await api("/api/auth/google", { method: "POST", body: { idToken: resp.credential } });
          localStorage.setItem(TOKEN_KEY, r.token);
          state.me = r.user;
          try { state.site = await api("/api/site"); } catch { /* 維持 */ }
          renderUserBox(); renderLeftNav();
          location.hash = "#/";
        } catch (e) { if (msg) msg.textContent = e.message; }
      },
    });
    const el = document.getElementById("googleBtn");
    if (el) window.google.accounts.id.renderButton(el, { theme: "outline", size: "large", text: "signin_with", locale: "ja" });
  };
  render();
}
function renderClaim() {
  if (!state.me) { app.innerHTML = requireLoginView("管理者セットアップ"); return; }
  if (state.site?.adminClaimed) {
    app.innerHTML = `<section class="empty"><h1>管理者は設定済みです</h1>
      <p>このWikiの管理者は1名のみで、既に設定されています。</p></section>`;
    return;
  }
  app.innerHTML = `<section class="card" style="max-width:560px;margin:auto">
    <p class="kicker">ADMIN SETUP</p><h1 style="margin:0 0 8px">管理者セットアップ</h1>
    <p>初回のみ、セットアップコードを入力したGoogleアカウントがこのWikiの唯一の管理者になります。一度設定すると、二度と変更できません。</p>
    <form id="claimForm">
      <div class="field"><label for="claimCode">セットアップコード</label>
      <input id="claimCode" type="password" required autocomplete="off"></div>
      <div class="toolbar"><button class="btn primary" type="submit">このアカウントを管理者にする</button></div>
      <p class="small" id="claimMsg" role="status" style="color:var(--danger)"></p>
    </form></section>`;
  document.getElementById("claimForm").onsubmit = async (e) => {
    e.preventDefault();
    if (!confirm("このGoogleアカウントを唯一の管理者に設定します。よろしいですか？")) return;
    try {
      const r = await api("/api/admin/claim", { method: "POST", body: { code: document.getElementById("claimCode").value } });
      state.me = r.user;
      state.site = await api("/api/site");
      renderUserBox(); renderLeftNav();
      location.hash = "#/admin";
    } catch (err) { document.getElementById("claimMsg").textContent = err.message; }
  };
}

// ---- ユーザーページ / ウォッチリスト ----
async function renderUser(id) {
  if (!state.apiOnline) { app.innerHTML = errorBox(new Error("API未接続のためユーザーページは表示できません")); return; }
  try {
    const { user, contributions, commentCount } = await api("/api/users/" + encodeURIComponent(id));
    app.innerHTML = `<article class="article">
      <div style="display:flex;gap:16px;align-items:center">
        ${user.avatar ? `<img src="${esc(user.avatar)}" alt="" style="width:72px;height:72px;border-radius:50%">`
          : `<div class="avatar-fallback" style="width:72px;height:72px;font-size:28px">${esc((user.name || "?").slice(0, 1))}</div>`}
        <div><h1 style="margin:0">${esc(user.name)}</h1>
          <p class="muted">${user.role === "admin" ? "管理者" : user.role === "moderator" ? "モデレーター" : "編集者"}
          ${user.banned ? "（停止中）" : ""}・登録 ${esc(fmtDate(user.createdAt))}・コメント ${commentCount}件</p></div>
      </div>
      <h2>投稿履歴</h2>
      ${contributions.length ? `<ul class="side-list">${contributions.map((c) =>
        `<li><a href="#/wiki/${encodeURIComponent(c.page.slug)}">${esc(c.page.title)}</a>
         <span class="small muted">${esc(fmtDate(c.createdAt))}・${esc(c.summary || "")}</span></li>`).join("")}</ul>`
        : '<p class="muted">まだ投稿がありません。</p>'}
    </article>`;
  } catch (e) { app.innerHTML = errorBox(e); }
}
async function renderWatchlist() {
  if (!state.me) { app.innerHTML = requireLoginView("ウォッチリスト"); return; }
  try {
    const { pages } = await api("/api/watchlist");
    renderList({ title: "ウォッチリスト", lead: "ウォッチ中のページ一覧です。", pages });
  } catch (e) { app.innerHTML = errorBox(e); }
}

// ---- 編集画面の追加機能（アップロード / ツールバー / プレビュー / 補完） ----
let lastFocusedTextarea = null;
function insertAtCursor(text) {
  const el = lastFocusedTextarea && document.contains(lastFocusedTextarea)
    ? lastFocusedTextarea : document.getElementById("f-body");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + text + el.value.slice(end);
  el.focus();
  el.setSelectionRange(start + text.length, start + text.length);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
async function reencodeImage(file) {
  // EXIF等のメタデータを落とすため canvas 経由で再エンコード（GIF/AVIFは対象外）
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width; canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  const type = file.type === "image/png" ? "image/png" : "image/jpeg";
  const blob = await new Promise((res) => canvas.toBlob(res, type, 0.92));
  if (!blob) return file;
  const name = file.name.replace(/\.[^.]*$/, "") + (type === "image/png" ? ".png" : ".jpg");
  return new File([blob], name, { type });
}
async function uploadMediaFile(file) {
  const msg = document.getElementById("uploadMsg");
  try {
    if (document.getElementById("mediaReencode")?.checked) {
      try { file = await reencodeImage(file); } catch { /* 失敗時は元ファイル */ }
    }
    const form = new FormData();
    form.append("file", file);
    form.append("description", document.getElementById("mediaDesc")?.value || "");
    form.append("license", document.getElementById("mediaLicense")?.value || "");
    const res = await fetch(CONFIG.apiBase.replace(/\/$/, "") + "/api/media", {
      method: "POST",
      headers: token() ? { Authorization: "Bearer " + token() } : {},
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || "アップロードに失敗しました");
    const m = data.media;
    insertAtCursor(`[[include component:image-block |name=${m.name} |caption=${String(m.description || "").replace(/[|\]]/g, "")} |width=300px |align=right]]\n`);
    const cover = document.getElementById("f-coverImage");
    if (cover && !cover.value) cover.value = m.name;
    if (msg) msg.textContent = `アップロード完了: ${m.name}（構文を挿入しました）`;
    loadMediaNames();
  } catch (e) {
    if (msg) msg.textContent = e.message;
  }
}
async function loadMediaNames() {
  const dl = document.getElementById("mediaNames");
  if (!dl || !state.apiOnline) return;
  try {
    const { media } = await api("/api/media");
    dl.innerHTML = media.map((m) => `<option value="${esc(m.name)}">`).join("");
    state.mediaNames = media.map((m) => m.name);
  } catch { /* 無視 */ }
}
function setupEditorExtras(p = null) {
  document.querySelectorAll("textarea").forEach((el) => {
    el.addEventListener("focus", () => { lastFocusedTextarea = el; });
  });
  lastFocusedTextarea = document.getElementById("f-body");
  const preview = document.getElementById("editPreview");
  const bodyEl = document.getElementById("f-body");
  const updatePreview = () => {
    if (preview && bodyEl) preview.innerHTML = renderMarkdown(bodyEl.value, {
      currentPage: p || { slug: document.getElementById("f-slug")?.value || "preview",
        title: document.getElementById("f-title")?.value || "",
        tags: (document.getElementById("f-tags")?.value || "").split(",").map((t) => t.trim()).filter(Boolean) },
    });
  };
  if (bodyEl) { bodyEl.addEventListener("input", updatePreview); updatePreview(); }
  document.querySelectorAll("#wikiToolbar [data-insert]").forEach((b) => {
    b.onclick = () => insertAtCursor(b.dataset.insert);
  });
  // [[ / [[[ 入力時の補完（ページ名・画像・コンポーネント・モジュール）
  const suggestBox = document.getElementById("suggestBox");
  if (bodyEl && suggestBox) {
    bodyEl.addEventListener("input", () => {
      const upto = bodyEl.value.slice(0, bodyEl.selectionStart);
      const m = upto.match(/\[\[\[?([^\]\n]*)$/);
      if (!m) { suggestBox.innerHTML = ""; return; }
      const q = m[1].toLowerCase();
      const entries = [
        ...state.pages.flatMap((pg) => [displayTitle(pg), pg.structured?.designation, pg.title]
          .filter(Boolean).map((n) => ({ label: `[[[${n}]]]`, insert: `[[[${n}]]]` }))),
        ...(state.mediaNames || []).flatMap((n) => [
          { label: `[[include component:image-block |name=${n} …]]`,
            insert: `[[include component:image-block |name=${n} |caption= |width=300px |align=right]]` },
          { label: `[[image ${n} width="300px"]]`, insert: `[[image ${n} width="300px" alt=""]]` },
        ]),
        { label: "[[toc]] 目次", insert: "[[toc]]" },
        { label: "[[module Rate]] 評価", insert: "[[module Rate]]" },
        { label: "[[module ListPages …]] 一覧", insert: '[[module ListPages category="level" limit="10"]]' },
        { label: "[[include component:warning …]] 警告",
          insert: "[[include component:warning |title=⚠ 警告 |body=本文]]" },
        { label: "[[include component:level-class …]] 危険度",
          insert: "[[include component:level-class |class=Class 2 |safety=不安定 |entities=あり]]" },
        { label: "[[collapsible …]] 折りたたみ",
          insert: '[[collapsible show="+ 開く" hide="- 閉じる"]]\n本文\n[[/collapsible]]' },
        { label: "[[tabview]] タブ", insert: "[[tabview]]\n[[tab 題名]]\n本文\n[[/tab]]\n[[/tabview]]" },
        { label: "[[footnote]] 脚注", insert: "[[footnote]]脚注[[/footnote]]" },
        { label: "[[gallery]] ギャラリー", insert: "[[gallery]]\n: ファイル名.jpg alt=\"説明\"\n[[/gallery]]" },
      ];
      const hits = entries.filter((e) => e.label.toLowerCase().includes(q)).slice(0, 8);
      suggestBox.innerHTML = hits.length
        ? `<div class="suggest-box">${hits.map((e, i) =>
            `<button type="button" data-suggest="${i}">${esc(e.label)}</button>`).join("")}</div>`
        : "";
      suggestBox.querySelectorAll("[data-suggest]").forEach((b) => b.onclick = () => {
        const start = bodyEl.selectionStart - m[0].length;
        bodyEl.value = bodyEl.value.slice(0, start) + hits[Number(b.dataset.suggest)].insert +
          bodyEl.value.slice(bodyEl.selectionStart);
        suggestBox.innerHTML = "";
        bodyEl.focus(); updatePreview();
      });
    });
  }
  // アップロード: ファイル選択 / D&D / 貼り付け
  const fileInput = document.getElementById("mediaFile");
  if (fileInput) fileInput.addEventListener("change", () => {
    if (fileInput.files[0]) uploadMediaFile(fileInput.files[0]);
    fileInput.value = "";
  });
  const dz = document.getElementById("dropzone");
  if (dz) {
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("drag"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("drag"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault(); dz.classList.remove("drag");
      const f = e.dataTransfer.files[0];
      if (f) uploadMediaFile(f);
    });
  }
  document.addEventListener("paste", function onPaste(e) {
    if (!document.getElementById("dropzone")) { document.removeEventListener("paste", onPaste); return; }
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (item) { e.preventDefault(); uploadMediaFile(item.getAsFile()); }
  });
  loadMediaNames();
}

// ---- メディアライブラリ ----
function mediaUrl(name) { return (CONFIG.apiBase || "").replace(/\/$/, "") + "/media/" + encodeURIComponent(name); }
async function renderMediaLibrary(q = "") {
  if (!state.apiOnline) {
    app.innerHTML = `<section class="empty"><h1>メディアライブラリ</h1>
      <p>API未接続のため、画像一覧は表示できません。</p></section>`;
    return;
  }
  try {
    const { media } = await api("/api/media" + (q ? "?q=" + encodeURIComponent(q) : ""));
    app.innerHTML = `<section class="card"><p class="kicker">MEDIA LIBRARY</p>
      <h1 style="margin:0 0 6px">メディアライブラリ</h1>
      <form id="mediaSearch" class="searchbar">
        <input type="search" id="mediaQ" value="${esc(q)}" placeholder="ファイル名・説明で検索" aria-label="画像を検索">
        <button class="btn" type="submit">検索</button>
      </form>
      <p class="muted small">記事には <code>[[include component:image-block |name=名前.jpg |caption=キャプション |width=300px |align=right]]</code> や <code>[[image 名前.jpg width="300px"]]</code> で埋め込めます。アップロードは記事の編集画面からできます。</p>
      <div class="gallery">${media.length ? media.map((m) => `
        <figure><a href="#/media/${encodeURIComponent(m.name)}"><img src="${esc(mediaUrl(m.name))}" alt="${esc(m.description || m.name)}" loading="lazy"></a>
        <figcaption><a href="#/media/${encodeURIComponent(m.name)}">${esc(m.name)}</a><br>
        <span class="muted">${esc(m.uploader?.name || "")}・${Math.round(m.size / 1024)}KB</span></figcaption></figure>`).join("")
        : '<p class="muted">まだ画像がありません。</p>'}</div></section>`;
    document.getElementById("mediaSearch").onsubmit = (e) => {
      e.preventDefault();
      renderMediaLibrary(document.getElementById("mediaQ").value.trim());
    };
  } catch (e) { app.innerHTML = errorBox(e); }
}
async function renderMediaDetail(name) {
  if (!state.apiOnline) { app.innerHTML = errorBox(new Error("API未接続のため表示できません")); return; }
  try {
    const { media: m } = await api("/api/media/" + encodeURIComponent(name));
    const canDelete = state.me && (state.me.id === m.uploader?.id || isMod());
    app.innerHTML = `<article class="article"><p class="kicker">MEDIA</p>
      <h1>${esc(m.name)}</h1>
      <p><img src="${esc(mediaUrl(m.name))}" alt="${esc(m.description || m.name)}" style="max-width:100%;border-radius:12px;border:1px solid var(--line)"></p>
      <table class="admin"><tbody>
        <tr><th>説明</th><td>${esc(m.description || "—")}</td></tr>
        <tr><th>ライセンス／出典</th><td>${esc(m.license || "—")}</td></tr>
        <tr><th>アップロード者</th><td>${m.uploader ? `<a href="#/user/${m.uploader.id}">${esc(m.uploader.name)}</a>` : "—"}</td></tr>
        <tr><th>形式・サイズ</th><td>${esc(m.mime)}・${Math.round(m.size / 1024)}KB</td></tr>
        <tr><th>日時</th><td>${esc(fmtDate(m.createdAt))}</td></tr>
      </tbody></table>
      <h2>埋め込み構文</h2>
      <p><code id="mediaSyntax">${esc(m.syntax)}</code></p>
      <p><code>[[image ${esc(m.name)} width="300px" alt="${esc(m.description || "")}"]]</code></p>
      <div class="toolbar">
        <button class="btn small" id="copySyntax" type="button">構文をコピー</button>
        ${state.me ? '<button class="btn small" id="reportMedia" type="button">通報</button>' : ""}
        ${canDelete ? '<button class="btn small danger" id="deleteMedia" type="button">削除</button>' : ""}
        <a class="btn small" href="#/media">ライブラリへ戻る</a>
      </div></article>`;
    document.getElementById("copySyntax").onclick = async (e) => {
      try { await navigator.clipboard.writeText(m.syntax); e.target.textContent = "コピーしました"; }
      catch { e.target.textContent = "コピーできませんでした"; }
    };
    const rep = document.getElementById("reportMedia");
    if (rep) rep.onclick = async () => {
      const reason = prompt("通報理由を入力してください");
      if (!reason) return;
      try {
        await api("/api/reports", { method: "POST", body: { targetType: "media", targetId: m.name, reason } });
        alert("通報を受け付けました");
      } catch (e) { alert(e.message); }
    };
    const del = document.getElementById("deleteMedia");
    if (del) del.onclick = async () => {
      if (!confirm("この画像を削除しますか？")) return;
      try {
        await api("/api/media/" + encodeURIComponent(m.name), { method: "DELETE" });
        location.hash = "#/media";
      } catch (e) { alert(e.message); }
    };
  } catch (e) { app.innerHTML = errorBox(e); }
}

// ---- 管理ダッシュボード ----
async function renderAdmin() {
  if (!state.me) { app.innerHTML = requireLoginView("管理画面"); return; }
  if (!isMod()) { app.innerHTML = errorBox(new Error("モデレーター以上の権限が必要です")); return; }
  app.innerHTML = '<section class="card"><p class="muted">読み込み中…</p></section>';
  try {
    const [stats, reports, users, pages, audit, mediaRes] = await Promise.all([
      api("/api/admin/stats"), api("/api/admin/reports?status=all"),
      api("/api/admin/users"), api("/api/admin/pages"), api("/api/admin/audit"),
      api("/api/admin/media").catch(() => ({ media: [], totalBytes: 0 })),
    ]);
    const st = stats.stats, settings = state.site?.settings || {};
    const openReports = reports.reports.filter((r) => r.status === "open");
    app.innerHTML = `<section class="card"><p class="kicker">ADMIN DASHBOARD</p>
      <h1 style="margin:0 0 14px">管理ダッシュボード</h1>
      <div class="stat-grid">
        ${[["ページ", st.pages], ["下書き", st.drafts], ["削除済み", st.deletedPages],
           ["ユーザー", st.users], ["BAN中", st.bannedUsers], ["コメント", st.comments],
           ["未処理の通報", st.openReports], ["リビジョン", st.revisions],
           ["画像", st.media ?? 0], ["画像容量", Math.round((st.mediaBytes || 0) / 1024) + "KB"]]
          .map(([k, v]) => `<div class="stat"><b>${esc(v)}</b>${esc(k)}</div>`).join("")}
      </div>

      <h2 style="margin-top:28px">通報キュー（未処理 ${openReports.length}件）</h2>
      ${reports.reports.length ? `<table class="admin"><thead><tr><th>対象</th><th>理由</th><th>通報者</th><th>状態</th><th></th></tr></thead>
        <tbody>${reports.reports.map((r) => `<tr>
          <td>${esc(r.targetType)}: ${esc(r.targetId)}</td><td>${esc(r.reason)}</td>
          <td>${esc(r.reporter.name)}</td><td>${esc(r.status)}</td>
          <td>${r.status === "open" ? `
            <button class="btn small" data-report-resolve="${r.id}" type="button">対応済み</button>
            <button class="btn small" data-report-reject="${r.id}" type="button">却下</button>` : ""}</td>
        </tr>`).join("")}</tbody></table>` : '<p class="muted">通報はありません。</p>'}

      <h2 style="margin-top:28px">ユーザー管理</h2>
      <table class="admin"><thead><tr><th>ユーザー</th><th>権限</th><th>状態</th><th></th></tr></thead>
      <tbody>${users.users.map((u) => `<tr>
        <td><a href="#/user/${u.id}">${esc(u.name)}</a>${u.email ? `<br><span class="small muted">${esc(u.email)}</span>` : ""}</td>
        <td>${esc(u.role)}</td><td>${u.banned ? "BAN中" : "通常"}</td>
        <td>${u.role === "admin" ? '<span class="muted small">管理者（変更不可）</span>' : `
          ${isAdmin() ? (u.role === "moderator"
            ? `<button class="btn small" data-role="${u.id}:editor" type="button">モデレーター解除</button>`
            : `<button class="btn small" data-role="${u.id}:moderator" type="button">モデレーター任命</button>`) : ""}
          <button class="btn small ${u.banned ? "" : "danger"}" data-ban="${u.id}:${u.banned ? "0" : "1"}" type="button">${u.banned ? "BAN解除" : "BAN"}</button>`}
        </td></tr>`).join("")}</tbody></table>

      <h2 style="margin-top:28px">ページ管理</h2>
      <table class="admin"><thead><tr><th>ページ</th><th>状態</th><th></th></tr></thead>
      <tbody>${pages.pages.map((p) => `<tr>
        <td><a href="#/wiki/${encodeURIComponent(p.slug)}">${esc(displayTitle(p))}</a><br><span class="small muted">${esc(p.slug)}</span></td>
        <td>${p.deleted ? "削除済み" : p.status}${p.protected ? "・保護中" : ""}</td>
        <td>
          <button class="btn small" data-protect="${esc(p.slug)}:${p.protected ? "0" : "1"}" type="button">${p.protected ? "保護解除" : "保護"}</button>
          <button class="btn small ${p.deleted ? "" : "danger"}" data-delete-page="${esc(p.slug)}:${p.deleted ? "0" : "1"}" type="button">${p.deleted ? "復元" : "削除"}</button>
        </td></tr>`).join("")}</tbody></table>

      <h2 style="margin-top:28px">メディア管理（容量概算 ${Math.round((mediaRes.totalBytes || 0) / 1024)}KB）</h2>
      ${mediaRes.media.length ? `<table class="admin"><thead><tr><th>画像</th><th>投稿者</th><th>サイズ</th><th>状態</th><th></th></tr></thead>
        <tbody>${mediaRes.media.slice(0, 50).map((m) => `<tr>
          <td><a href="#/media/${encodeURIComponent(m.name)}">${esc(m.name)}</a></td>
          <td>${esc(m.uploader?.name || "")}</td><td>${Math.round(m.size / 1024)}KB</td>
          <td>${m.deleted ? "削除済み" : "公開中"}</td>
          <td>${m.deleted ? "" : `<button class="btn small danger" data-delete-media="${esc(m.name)}" type="button">削除</button>`}</td>
        </tr>`).join("")}</tbody></table>` : '<p class="muted">画像はありません。</p>'}

      ${isAdmin() ? `<h2 style="margin-top:28px">サイト設定（管理者のみ）</h2>
      <form id="settingsForm" class="form">
        <div class="field"><label for="set-site-name">サイト名</label>
          <input id="set-site-name" value="${esc(settings.site_name || "")}"></div>
        <div class="field full"><label for="set-announcement">お知らせ文</label>
          <textarea id="set-announcement" style="min-height:64px">${esc(settings.announcement || "")}</textarea></div>
        <label><input type="checkbox" id="set-edit-restricted" ${settings.edit_restricted_admin_only ? "checked" : ""}> 編集を管理者のみに制限</label>
        <label><input type="checkbox" id="set-registration-closed" ${settings.registration_closed ? "checked" : ""}> 新規登録を停止</label>
        <label><input type="checkbox" id="set-comments-closed" ${settings.comments_closed ? "checked" : ""}> コメントを停止</label>
        <div class="field full"><div class="toolbar"><button class="btn primary" type="submit">設定を保存</button></div>
        <p class="small muted" id="settingsMsg" role="status"></p></div>
      </form>` : ""}

      <h2 style="margin-top:28px">監査ログ</h2>
      <table class="admin"><thead><tr><th>日時</th><th>実行者</th><th>操作</th><th>対象</th></tr></thead>
      <tbody>${audit.audit.slice(0, 100).map((a) => `<tr>
        <td>${esc(fmtDate(a.createdAt))}</td><td>${esc(a.actor?.name || "—")}</td>
        <td>${esc(a.action)}</td><td>${esc(a.target)} ${esc(a.detail)}</td></tr>`).join("")}</tbody></table>
    </section>`;

    const act = async (fn) => { try { await fn(); await refreshPages(); renderAdmin(); } catch (e) { alert(e.message); } };
    document.querySelectorAll("[data-report-resolve]").forEach((b) => b.onclick = () =>
      act(() => api("/api/admin/reports/" + b.dataset.reportResolve, { method: "PUT", body: { status: "resolved" } })));
    document.querySelectorAll("[data-report-reject]").forEach((b) => b.onclick = () =>
      act(() => api("/api/admin/reports/" + b.dataset.reportReject, { method: "PUT", body: { status: "rejected" } })));
    document.querySelectorAll("[data-role]").forEach((b) => b.onclick = () => {
      const [id, role] = b.dataset.role.split(":");
      act(() => api("/api/admin/users/" + id, { method: "PUT", body: { role } }));
    });
    document.querySelectorAll("[data-ban]").forEach((b) => b.onclick = () => {
      const [id, v] = b.dataset.ban.split(":");
      if (v === "1" && !confirm("このユーザーをBANしますか？")) return;
      act(() => api("/api/admin/users/" + id, { method: "PUT", body: { banned: v === "1" } }));
    });
    document.querySelectorAll("[data-protect]").forEach((b) => b.onclick = () => {
      const [slug, v] = b.dataset.protect.split(":");
      act(() => api("/api/admin/pages/" + encodeURIComponent(slug), { method: "PUT", body: { protected: v === "1" } }));
    });
    document.querySelectorAll("[data-delete-page]").forEach((b) => b.onclick = () => {
      const [slug, v] = b.dataset.deletePage.split(":");
      if (v === "1" && !confirm("このページを削除しますか？（復元可能）")) return;
      act(() => api("/api/admin/pages/" + encodeURIComponent(slug), { method: "PUT", body: { deleted: v === "1" } }));
    });
    document.querySelectorAll("[data-delete-media]").forEach((b) => b.onclick = () => {
      if (!confirm("この画像を削除しますか？")) return;
      act(() => api("/api/media/" + encodeURIComponent(b.dataset.deleteMedia), { method: "DELETE" }));
    });
    const sf = document.getElementById("settingsForm");
    if (sf) sf.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = await api("/api/admin/settings", { method: "PUT", body: {
          site_name: document.getElementById("set-site-name").value,
          announcement: document.getElementById("set-announcement").value,
          edit_restricted_admin_only: document.getElementById("set-edit-restricted").checked,
          registration_closed: document.getElementById("set-registration-closed").checked,
          comments_closed: document.getElementById("set-comments-closed").checked,
        }});
        if (state.site) state.site.settings = r.settings;
        document.getElementById("settingsMsg").textContent = "保存しました";
      } catch (err) { document.getElementById("settingsMsg").textContent = err.message; }
    };
  } catch (e) { app.innerHTML = errorBox(e); }
}

// ---- 静的ページ ----
function renderGuide() {
  app.innerHTML = `<article class="article"><p class="kicker">WRITING GUIDE</p>
    <h1>階層記事の書き方</h1>
    <p>このWikiの階層は <b>Level XXX-SS</b> 形式のSS系階層として記録します（例：Level 147-SS）。新規作成時は未使用の番号候補が自動で提案されます。</p>
    <h2>1. 一文で言える異常を決める</h2>
    <p>例：「時計が1時47分で止まった待合室」「すべての温度計が36.5℃を示す廊下」。場所そのものは日常的で、ルールが1つだけ壊れていると強いです。</p>
    <h2>2. してはいけないことを決める</h2>
    <p>「番号が呼ばれても立つな」「体温を測り直すな」のような、読者が守りたくなる／破りたくなるルールが階層の核になります。</p>
    <h2>3. 入口と出口は、少しだけ未確認にする</h2>
    <p>全部説明しきらないこと。「出口があるらしい」「ただし記録はない」という余白が、Wiki記事の怖さになります。</p>
    <h2>4. 画像と構文を使う</h2>
    <p>本文はWikidot構文で書きます。見出しは <code>+ 概要</code>、内部リンクは <code>[[[147-SS|待合室]]]</code>、目次は <code>[[toc]]</code>、評価は <code>[[module Rate]]</code>。編集画面から画像をアップロードでき、<code>[[include component:image-block |name=名前.jpg |caption=キャプション |width=300px |align=right]]</code> で埋め込めます。警告は <code>[[include component:warning |title=⚠ 警告 |body=本文]]</code>。詳しくは<a href="#/syntax">構文ヘルプ</a>へ。</p>
    <h2>5. 探索ログで終わらせる</h2>
    <p>最後に短い記録を置くと、設定資料が「実際に誰かが入った場所」に変わります。</p>
    <div class="notice"><b>注意：</b>既存Wikiの文章・画像・階層設定をそのまま使わず、自分の場所・自分のルールで書きましょう。画像は自分で撮影・作成したものか、利用が許可されたものだけをアップロードしてください。</div>
    <p><a class="btn primary" href="#/new">新規ページを作る</a></p></article>`;
}
function renderSyntax() {
  const icon = "https://c-b-world.github.io/backrooms-wiki/icon.svg";
  const demo = { slug: "level-147-ss", title: "放送終了後の待合室", tags: ["待合室", "放送"] };
  const examples = [
    ["見出し（+ の数で階層）", "+ 概要\n++ 性質\n+++ 詳細"],
    ["文字装飾", "**太字** //斜体// __下線__ --取り消し-- {{等幅}} ^^上付き^^ ,,下付き,, ##red|赤い文字## [[size 130%]]大きい文字[[/size]]"],
    ["span（styleは安全なものだけ）", '[[span style="color:#8a1f1f;font-weight:bold"]]赤く太い文字[[/span]]'],
    ["内部リンク", "[[[147-SS]]] / [[[147-SS|あの待合室]]] / [[[level:level-147-ss|カテゴリ付き]]] / [[[365-SS#toc0|アンカー付き]]]"],
    ["外部リンク・自動リンク", "[https://example.com 外部リンク] / [*https://example.com 新規タブ] / https://example.com"],
    ["アンカー", "[[# 印]]ここが印の場所。[#印 印へ飛ぶ]"],
    ["段落・改行・水平線", "一段落目。\n\n二段落目（行末に _ で改行）_\n次の行。\n----"],
    ["引用ブロック", "> 番号が呼ばれても、立たないでください。\n>> 二重の引用\n> 引用に戻る"],
    ["リスト・定義リスト", "* 一つ目\n * 子項目\n* 二つ目\n# 一番\n# 二番\n: 用語 : 定義文"],
    ["表（パイプ形式）", "||~ 項目 || 表示 ||\n|| 室温 || 36.5℃ ||\n|| 結合セル |||| 値 ||"],
    ["表（tableタグ形式）", "[[table]]\n[[row]]\n[[hcell]]地域[[/hcell]]\n[[hcell]]降水確率[[/hcell]]\n[[/row]]\n[[row]]\n[[cell]]画面前[[/cell]]\n[[cell]]100％[[/cell]]\n[[/row]]\n[[/table]]"],
    ["画像", `[[image ${icon} width="120px" alt="アイコン"]]\n[[f>image ${icon} width="80px"]]右フロートの画像と回り込む本文。アップロード済みファイルはファイル名だけで指定できます。~~~~`],
    ["image-block（キャプション付き画像）", `[[include component:image-block |name=${icon} |caption=午前1時47分の待合室 |width=200px |align=right]]\n本文はここから。~~~~`],
    ["ギャラリー", `[[gallery]]\n: ${icon} alt="アイコン1"\n: ${icon} alt="アイコン2"\n[[/gallery]]`],
    ["警告・危険度コンポーネント", "[[include component:warning |title=⚠ 警告 |body=番号が呼ばれても、**絶対に立たないこと**。]]\n[[include component:level-class |class=Class 2 |safety=不安定 |entities=あり]]"],
    ["目次", "[[toc]]\n+ 概要\n本文。\n+ 性質\n本文。"],
    ["折りたたみ", '[[collapsible show="+ 探索ログを開く" hide="- 閉じる"]]\n> 01:47　まだ1時47分。\n[[/collapsible]]'],
    ["タブ", "[[tabview]]\n[[tab 入口]]\n入口の説明。\n[[/tab]]\n[[tab 出口]]\n出口の説明。\n[[/tab]]\n[[/tabview]]"],
    ["脚注", "人数を数えると増える[[footnote]]数え終わる頃には必ず1人増えている。[[/footnote]]とされる。"],
    ["参考文献", "天気予報は地域名を近づけていく((bibcite forecast))。\n[[bibliography title=\"参考文献\"]]\n: forecast : 架空の天気予報記録\n[[/bibliography]]"],
    ["配置・div・フロート解除", "[[=]]\n中央寄せのブロック\n[[/=]]\n[[div class=\"notice\"]]\n注意書きのdiv。\n[[/div]]\n~~~~"],
    ["コード・数式", "[[code type=\"javascript\"]]\nconst t = \"1:47\";\n[[/code]]\n[[$ x^2 + y^2 = 36.5 $]]"],
    ["条件表示（iftags）", "[[iftags +待合室]]このページは「待合室」タグ付きなので表示されます。[[/iftags]]\n[[iftags -待合室]]こちらは表示されません。[[/iftags]]"],
    ["ボタン・ユーザー・ファイル", "[[button edit]] [[button history]] [[button print]]\n[[user 編集者名]] / [[file ファイル名.jpg | ファイルへのリンク]]"],
    ["評価モジュール（Rate）", "[[module Rate]]"],
    ["ページ一覧モジュール（ListPages）", '[[module ListPages category="level" limit="5"]]'],
    ["リテラル・コメント", "@@**そのまま表示**@@[!-- このコメントは描画されません --]"],
    ["後方互換（旧構文）", "== 見出し ==\n\'\'\'太字\'\'\'  と [[147-SS]] と {{警告|旧テンプレートも使えます}}"],
  ];
  app.innerHTML = `<article class="article"><p class="kicker">SYNTAX HELP</p>
    <h1>Wikidot構文ヘルプ</h1>
    <p>このWikiの本文は、Wikidotの構文を再現した専用構文で書きます。存在しないページへの内部リンクは<span class="redlink">赤リンク</span>になり、クリックで新規作成へ進めます。他ページの取り込みは <code>[[include ページ名 変数=値]]</code>（取り込まれた側では <code>{$変数}</code> で置換）です。</p>
    <div class="notice"><b>セキュリティのため無効化している構文：</b><code>[[iframe]]</code>、<code>[[embed]]</code>、<code>[[html]]</code> など任意HTML／スクリプト埋め込みは実装していません（そのまま文字として表示されます）。style属性も安全なプロパティだけが有効です。</div>
    ${examples.map(([title, code]) => `<h2>${esc(title)}</h2>
      <pre class="syntax-src">${esc(code)}</pre>
      <div class="md preview-box">${renderMarkdown(code, { currentPage: demo, rating: { score: 3, count: 5, myVote: 0 } })}</div>`).join("")}
    <h2>画像アップロードについて</h2>
    <p>編集画面でファイル選択・ドラッグ＆ドロップ・貼り付け（Ctrl+V）からアップロードできます。JPEG/PNG/WebP/GIF/AVIFのみ（SVG不可）、最大5MB。アップロード後は image-block 構文がカーソル位置に自動挿入されます。カバー画像（情報ボックス画像）も編集画面で指定できます。</p>
    <div class="notice">画像にはEXIF情報（位置情報など）が含まれる場合があります。編集画面の「再エンコード」チェックを入れると、アップロード前にメタデータを落とせます（JPEG/PNG/WebP）。</div>
  </article>`;
}
function renderPrivacy() {
  app.innerHTML = `<article class="article"><p class="kicker">PRIVACY POLICY</p>
    <h1>プライバシーポリシー</h1>
    <h2>取得する情報</h2>
    <p>Googleログイン時に、Googleアカウントの名前・メールアドレス・プロフィールアイコン・GoogleアカウントID（sub）を取得します。パスワードを取得することはありません。</p>
    <h2>保存場所と利用目的</h2>
    <p>取得した情報は、本Wikiの認証・編集者表示・荒らし対策（BAN・通報対応）のために、Cloudflare Workers / D1 上に保存します。メールアドレスは公開されず、管理者だけが管理画面で確認できます。投稿内容・コメント・アップロード画像は公開されます。</p>
    <h2>画像のメタデータ</h2>
    <p>アップロード画像にはEXIF情報（位置情報など）が含まれる場合があります。編集画面の再エンコード機能でメタデータを落とすことを推奨します。</p>
    <h2>削除依頼</h2>
    <p>アカウント情報・投稿・画像の削除を希望する場合は、サイト管理者へ連絡してください。本人確認のうえ、合理的な範囲で削除・匿名化を行います。</p>
    <h2>Cookie等</h2>
    <p>ログインセッションはブラウザのlocalStorageに保存します。広告・トラッキング目的のCookieは使用しません。</p>
  </article>`;
}
function renderTerms() {
  app.innerHTML = `<article class="article"><p class="kicker">TERMS</p>
    <h1>利用規約</h1>
    <h2>投稿について</h2>
    <p>投稿する文章・画像は、自分で作成したものか、利用が許可されたものに限ります。他者の著作物を無断で転載しないでください。既存Wikiの文章・画像の丸写しは禁止です。</p>
    <h2>禁止事項</h2>
    <p>荒らし、なりすまし、個人情報の公開、違法・有害なコンテンツの投稿、サイト運営を妨害する行為を禁止します。違反した場合は、投稿の削除・編集制限・アカウント停止（BAN）を行うことがあります。</p>
    <h2>管理について</h2>
    <p>管理者・モデレーターは、通報対応、ページの保護・削除、ユーザー管理、サイト設定の変更を行うことがあります。編集履歴は原則として公開されます。</p>
    <h2>免責</h2>
    <p>本サイトは非公式ファンWikiであり、掲載内容はフィクションです。内容の正確性・サービスの継続性を保証しません。</p>
  </article>`;
}

// ---- ルーター ----
function router() {
  const rawHash = location.hash || "#/";
  if (rawHash !== "#" && !rawHash.startsWith("#/")) {
    // ページ内アンカー（#toc0 / #fn-1 など）はルート遷移ではなくスクロール
    const el = document.getElementById(decodeURIComponent(rawHash.slice(1)));
    if (el) { el.scrollIntoView(); return; }
    if (app.innerHTML) return;
  }
  document.title = "BACKROOMS WIKI — オリジナル階層記録";
  const hash = rawHash.startsWith("#/") ? rawHash : "#/";
  const [pathPart, queryPart] = hash.replace(/^#\//, "").split("?");
  const parts = pathPart.split("/").filter(Boolean).map(decodeURIComponent);
  const query = new URLSearchParams(queryPart || "");
  const [head, arg, arg2] = parts;
  window.scrollTo({ top: 0 });
  if (!head) return renderHome();
  switch (head) {
    case "levels": return renderList({ title: "階層一覧", lead: "SS系階層の一覧（XXX-SS順）。",
      pages: sortLevels(state.pages.filter((p) => p.type === "level")) });
    case "entities": return renderList({ title: "実体一覧", lead: "階層の中で確認された実体の記録。",
      pages: state.pages.filter((p) => p.type === "entity") });
    case "objects": return renderList({ title: "オブジェクト一覧", lead: "階層内で見つかる物品の記録。",
      pages: state.pages.filter((p) => p.type === "object") });
    case "logs": return renderList({ title: "探索ログ", lead: "探索者から回収された記録。",
      pages: state.pages.filter((p) => p.type === "log") });
    case "wiki": case "level": return renderArticle(arg, query.get("anchor") || "");
    case "talk": return renderTalk(arg);
    case "history": return renderHistory(arg);
    case "revision": return renderRevision(arg, arg2);
    case "edit": return renderEdit(arg);
    case "new": return renderEdit(null, query.get("type") || undefined, query.get("title") || undefined);
    case "search": return renderSearch(query.get("q") || arg || "");
    case "category": return renderList({ title: "カテゴリ：" + arg, lead: "",
      pages: sortLevels(state.pages.filter((p) => (p.categories || []).includes(arg))) });
    case "tag": return renderList({ title: "タグ：" + arg, lead: "",
      pages: sortLevels(state.pages.filter((p) => (p.tags || []).includes(arg))) });
    case "title": {
      const slug = resolvePageTitle(arg || "");
      if (slug) { location.hash = "#/wiki/" + encodeURIComponent(slug); return; }
      location.hash = "#/new?title=" + encodeURIComponent(arg || "");
      return;
    }
    case "recent": return renderRecent();
    case "media": return arg ? renderMediaDetail(arg) : renderMediaLibrary();
    case "login": return renderLogin();
    case "claim": return renderClaim();
    case "user": return renderUser(arg);
    case "watchlist": return renderWatchlist();
    case "admin": return renderAdmin();
    case "guide": return renderGuide();
    case "syntax": return renderSyntax();
    case "privacy": return renderPrivacy();
    case "terms": return renderTerms();
    default: return renderHome();
  }
}

document.getElementById("topSearch").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = document.getElementById("topSearchInput").value.trim();
  if (q) location.hash = "#/search?q=" + encodeURIComponent(q);
});
document.getElementById("randomLink").addEventListener("click", (e) => {
  e.preventDefault();
  if (!state.pages.length) return;
  const p = state.pages[Math.floor(Math.random() * state.pages.length)];
  location.hash = "#/wiki/" + encodeURIComponent(p.slug);
});
document.addEventListener("click", async (e) => {
  const tabBtn = e.target.closest("[data-tab-target]");
  if (tabBtn) {
    const view = tabBtn.closest("[data-tabview]");
    if (view) {
      view.querySelectorAll(".tab-btn").forEach((b) => {
        b.classList.toggle("active", b === tabBtn);
        b.setAttribute("aria-selected", b === tabBtn ? "true" : "false");
      });
      view.querySelectorAll(".tab-panel").forEach((panel) =>
        panel.classList.toggle("active", panel.id === tabBtn.dataset.tabTarget));
    }
    return;
  }
  if (e.target.closest("[data-wiki-print]")) { window.print(); return; }
  const rateBtn = e.target.closest("[data-rate-value]");
  if (rateBtn) {
    const widget = rateBtn.closest("[data-rate-page]");
    const slug = widget?.dataset.ratePage || state.currentPage?.slug;
    if (!slug) return;
    if (!state.me || !state.apiOnline) { location.hash = "#/login"; return; }
    const value = Number(rateBtn.dataset.rateValue);
    try {
      const { rating } = await api("/api/pages/" + encodeURIComponent(slug) + "/rating",
        { method: "POST", body: { value } });
      document.querySelectorAll("[data-rate-page]").forEach((w) => {
        if (w.dataset.ratePage !== slug) return;
        const score = w.querySelector("[data-rate-score]");
        if (score) score.textContent = (rating.score > 0 ? "+" : "") + rating.score;
        w.querySelectorAll("[data-rate-value]").forEach((b) => {
          const active = Number(b.dataset.rateValue) === rating.myVote && rating.myVote !== 0;
          b.classList.toggle("active", active);
          b.setAttribute("aria-pressed", active ? "true" : "false");
        });
      });
      if (state.currentPage?.slug === slug) state.currentPage.rating = rating;
    } catch (err) { alert(err.message); }
  }
});
window.addEventListener("hashchange", router);
loadInitial().then(router);
