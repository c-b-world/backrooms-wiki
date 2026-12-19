// Backrooms Wiki API — Cloudflare Workers + D1（依存なし・素のJS）
// フロント: GitHub Pages (https://c-b-world.github.io/backrooms-wiki/)
// 認証: Google Identity Services の ID トークンを Worker 側で厳密検証し、
//       自前のセッショントークン（ハッシュ保存・期限付き）を発行する。
// 管理者: 初回のみ、セットアップコード（secret のハッシュ照合）で
//         Google ログイン済み本人が1回だけ claim できる。以後はその
//         Google アカウント（sub）だけが管理者。管理者を増やす機能はない。

const ALLOWED_ORIGIN_HOSTS = new Set(["c-b-world.github.io"]);
const PAGE_TYPES = ["level", "entity", "object", "log", "general"];
const ROLES = ["admin", "moderator", "editor"];
const DEFAULT_SETTINGS = {
  site_name: "BACKROOMS WIKI",
  announcement: "番号が呼ばれても、立たないでください。Level 147-SSの調査は継続中です。",
  edit_restricted_admin_only: false,
  registration_closed: false,
  comments_closed: false,
};
const LIMITS = {
  title: 200, summary: 1000, body: 100000, structured: 100000,
  comment: 4000, reason: 1000, editSummary: 300, tag: 50, tags: 20,
  categories: 10, name: 200,
};

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status; this.code = code;
  }
}
const bad = (msg) => new ApiError(400, "bad_request", msg);
const unauthorized = (msg = "ログインが必要です") => new ApiError(401, "unauthorized", msg);
const forbidden = (msg = "権限がありません") => new ApiError(403, "forbidden", msg);
const notFound = (msg = "見つかりません") => new ApiError(404, "not_found", msg);

export function nowIso() { return new Date().toISOString(); }
export function isModOrAdmin(user) { return !!user && (user.role === "admin" || user.role === "moderator"); }
export function isAdmin(user) { return !!user && user.role === "admin"; }

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  let allowed = "";
  try {
    const u = new URL(origin);
    if (u.protocol === "https:" && ALLOWED_ORIGIN_HOSTS.has(u.hostname)) allowed = origin;
    if ((u.hostname === "localhost" || u.hostname === "127.0.0.1") && (u.protocol === "http:" || u.protocol === "https:")) allowed = origin;
  } catch { /* Origin なし */ }
  const h = { "Vary": "Origin", "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Max-Age": "86400" };
  if (allowed) h["Access-Control-Allow-Origin"] = allowed;
  return h;
}
function json(request, status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(request) },
  });
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function timingSafeEqual(a, b) {
  const ea = new TextEncoder().encode(String(a)), eb = new TextEncoder().encode(String(b));
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---- Google ID トークン検証（JWKS / RS256） ----
let jwksCache = { keys: null, expires: 0 };
function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function b64urlToJson(s) { return JSON.parse(new TextDecoder().decode(b64urlToBytes(s))); }

export async function verifyGoogleIdToken(idToken, clientId, fetchFn = fetch) {
  if (!clientId) throw new ApiError(503, "not_configured", "Googleログインは設定待ちです");
  if (typeof idToken !== "string" || idToken.length > 8192) throw unauthorized("IDトークンが不正です");
  const parts = idToken.split(".");
  if (parts.length !== 3) throw unauthorized("IDトークンが不正です");
  let header, payload;
  try { header = b64urlToJson(parts[0]); payload = b64urlToJson(parts[1]); }
  catch { throw unauthorized("IDトークンが不正です"); }
  if (header.alg !== "RS256" || !header.kid) throw unauthorized("IDトークンが不正です");

  if (!jwksCache.keys || Date.now() > jwksCache.expires) {
    const res = await fetchFn("https://www.googleapis.com/oauth2/v3/certs");
    if (!res.ok) throw new ApiError(502, "google_unavailable", "Googleの公開鍵を取得できませんでした");
    const data = await res.json();
    jwksCache = { keys: data.keys || [], expires: Date.now() + 3600_000 };
  }
  const jwk = jwksCache.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw unauthorized("IDトークンの署名鍵が見つかりません");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) throw unauthorized("IDトークンの署名が不正です");

  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== clientId) throw unauthorized("IDトークンの宛先が不正です");
  if (payload.iss !== "https://accounts.google.com" && payload.iss !== "accounts.google.com") throw unauthorized("IDトークンの発行者が不正です");
  if (!payload.exp || payload.exp <= now) throw unauthorized("IDトークンの期限が切れています");
  if (payload.iat && payload.iat > now + 300) throw unauthorized("IDトークンが不正です");
  if (!payload.sub || !payload.email) throw unauthorized("IDトークンに必要な情報がありません");
  if (payload.email_verified !== true && payload.email_verified !== "true") throw forbidden("メールアドレスが確認済みのGoogleアカウントでログインしてください");
  return {
    sub: String(payload.sub), email: String(payload.email),
    name: String(payload.name || "").slice(0, LIMITS.name),
    avatar: typeof payload.picture === "string" && payload.picture.startsWith("https://") ? payload.picture.slice(0, 500) : "",
  };
}

// ---- DB ヘルパー（D1 互換インターフェースのみ使用） ----
async function first(db, sql, ...params) { return db.prepare(sql).bind(...params).first(); }
async function all(db, sql, ...params) { const r = await db.prepare(sql).bind(...params).all(); return r.results || []; }
async function run(db, sql, ...params) { return db.prepare(sql).bind(...params).run(); }

async function getSettings(db) {
  const rows = await all(db, "SELECT key, value FROM settings");
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) { try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; } }
  return out;
}
async function audit(db, actorId, action, target = "", detail = "") {
  await run(db, "INSERT INTO audit_log (actor_id, action, target, detail, created_at) VALUES (?,?,?,?,?)",
    actorId ?? null, action, String(target).slice(0, 200), String(detail).slice(0, 1000), nowIso());
}

export async function checkRateLimit(db, key, limit, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await first(db, "SELECT window_start, count FROM rate_limits WHERE key = ?", key);
  if (!row || now - row.window_start >= windowSec) {
    await run(db, "INSERT INTO rate_limits (key, window_start, count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1", key, now);
    return;
  }
  if (row.count >= limit) throw new ApiError(429, "rate_limited", "操作が多すぎます。しばらく待ってから再試行してください");
  await run(db, "UPDATE rate_limits SET count = count + 1 WHERE key = ?", key);
}
function rateLimit(env, name, fallback) {
  const v = parseInt(env["RATE_LIMIT_" + name] || "", 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown";
}

async function getSessionUser(db, request) {
  const auth = request.headers.get("Authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/);
  if (!m) return null;
  const hash = await sha256Hex(m[1].trim());
  const row = await first(db,
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`, hash, nowIso());
  return row || null;
}
function requireUser(user) { if (!user) throw unauthorized(); return user; }
function requireWritable(user) {
  requireUser(user);
  if (user.banned) throw forbidden("このアカウントは停止されています");
  return user;
}
function requireMod(user) { requireWritable(user); if (!isModOrAdmin(user)) throw forbidden("モデレーター以上の権限が必要です"); return user; }
function requireAdmin(user) { requireWritable(user); if (!isAdmin(user)) throw forbidden("管理者権限が必要です"); return user; }

async function readJson(request) {
  const text = await request.text();
  if (text.length > 262144) throw bad("リクエストが大きすぎます");
  if (!text) return {};
  try { const v = JSON.parse(text); if (!v || typeof v !== "object" || Array.isArray(v)) throw 0; return v; }
  catch { throw bad("JSONが不正です"); }
}
function str(v, max, label, { required = false } = {}) {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") throw bad(label + "が不正です");
  v = v.trim();
  if (required && !v) throw bad(label + "は必須です");
  if (v.length > max) throw bad(label + "が長すぎます（最大" + max + "文字）");
  return v;
}
function strArray(v, maxItems, maxLen, label) {
  if (v === undefined || v === null) return [];
  if (typeof v === "string") v = v.split(",");
  if (!Array.isArray(v)) throw bad(label + "が不正です");
  const out = [...new Set(v.map((x) => str(x, maxLen, label)).filter(Boolean))];
  if (out.length > maxItems) throw bad(label + "が多すぎます（最大" + maxItems + "件）");
  return out;
}
export function validateSlug(slug) {
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) {
    throw bad("スラッグは小文字英数字とハイフンで、80文字以内にしてください");
  }
  return slug;
}
function validatePageInput(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.type !== undefined) {
    if (!PAGE_TYPES.includes(body.type)) throw bad("ページ種別が不正です");
    out.type = body.type;
  }
  if (!partial || body.title !== undefined) out.title = str(body.title, LIMITS.title, "タイトル", { required: true });
  if (!partial || body.summary !== undefined) out.summary = str(body.summary, LIMITS.summary, "要約");
  if (!partial || body.body !== undefined) out.body = str(body.body, LIMITS.body, "本文");
  if (!partial || body.status !== undefined) {
    const s = body.status === undefined ? "published" : body.status;
    if (!["draft", "published"].includes(s)) throw bad("状態が不正です");
    out.status = s;
  }
  if (!partial || body.statusLabel !== undefined) out.status_label = str(body.statusLabel, 50, "状態ラベル");
  if (!partial || body.tags !== undefined) out.tags = strArray(body.tags, LIMITS.tags, LIMITS.tag, "タグ");
  if (!partial || body.categories !== undefined) out.categories = strArray(body.categories, LIMITS.categories, LIMITS.tag, "カテゴリ");
  if (!partial || body.structured !== undefined) {
    const s = body.structured === undefined ? {} : body.structured;
    if (!s || typeof s !== "object" || Array.isArray(s)) throw bad("構造化フィールドが不正です");
    const cleaned = {};
    for (const [k, v] of Object.entries(s)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(k)) throw bad("構造化フィールド名が不正です: " + k);
      cleaned[k] = str(v, 20000, "フィールド「" + k + "」");
    }
    if (JSON.stringify(cleaned).length > LIMITS.structured) throw bad("構造化フィールドが大きすぎます");
    out.structured = cleaned;
  }
  return out;
}
function parseJsonSafe(text, fallback) { try { return JSON.parse(text); } catch { return fallback; } }
function pageSnapshot(row) {
  return {
    slug: row.slug, type: row.type, title: row.title, summary: row.summary, body: row.body,
    structured: parseJsonSafe(row.structured, {}), tags: parseJsonSafe(row.tags, []),
    categories: parseJsonSafe(row.categories, []), status: row.status, statusLabel: row.status_label || "",
  };
}
function serializePage(row, { detail = false } = {}) {
  const p = {
    id: row.id, slug: row.slug, type: row.type, title: row.title, summary: row.summary,
    tags: parseJsonSafe(row.tags, []), categories: parseJsonSafe(row.categories, []),
    status: row.status, statusLabel: row.status_label || "",
    protected: !!row.protected, deleted: !!row.deleted,
    createdBy: row.created_by, updatedBy: row.updated_by,
    createdAt: row.created_at, updatedAt: row.updated_at,
    structured: parseJsonSafe(row.structured, {}),
    ratingScore: row.rating_score ?? 0,
    ratingCount: row.rating_count ?? 0,
  };
  if (detail) p.body = row.body;
  return p;
}
function publicUser(row) {
  return { id: row.id, name: row.name, avatar: row.avatar, role: row.role, banned: !!row.banned, createdAt: row.created_at };
}
async function insertRevision(db, pageRow, editorId, summary) {
  await run(db, "INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at) VALUES (?,?,?,?,?)",
    pageRow.id, editorId ?? null, str(summary || "", LIMITS.editSummary, "編集概要"),
    JSON.stringify(pageSnapshot(pageRow)), nowIso());
}
async function getPageRow(db, slug) {
  return first(db, "SELECT * FROM pages WHERE slug = ?", slug);
}
function canViewPage(user, row) {
  if (!row) return false;
  if (row.deleted) return isModOrAdmin(user);
  if (row.status === "published") return true;
  return !!user && (row.created_by === user.id || isModOrAdmin(user));
}
async function assertCanEdit(db, user, row) {
  requireWritable(user);
  const settings = await getSettings(db);
  if (settings.edit_restricted_admin_only && !isAdmin(user)) throw forbidden("現在、編集は管理者のみに制限されています");
  if (row && row.deleted) throw forbidden("削除済みページは編集できません。まず復元してください");
  if (row && row.protected && !isModOrAdmin(user)) throw forbidden("このページは保護されています（モデレーター以上のみ編集可）");
  if (row && row.status === "draft" && row.created_by !== user.id && !isModOrAdmin(user)) throw forbidden("他人の下書きは編集できません");
}

// XXX-SS改番前の旧slug互換
export const PAGE_ALIASES = {
  "level-147": "level-147-ss",
  "level-365": "level-365-ss",
  "level-hitoame": "level-100-ss",
};
export function resolveSlug(slug) { return PAGE_ALIASES[slug] || slug; }
// XXX-SS番号の重複チェック用: designation 正規化（"Level 147-SS" / "147-SS" / "ss147" 等を同一視）
export function normalizeDesignation(s) {
  return String(s || "").toUpperCase().replace(/^LEVEL\s*/, "").replace(/[\s_-]/g, "");
}

async function handleAuthGoogle(db, env, request, deps) {
  await checkRateLimit(db, "login:" + clientIp(request), rateLimit(env, "LOGIN", 20), 600);
  const body = await readJson(request);
  const verify = deps.verifyGoogleToken || ((t) => verifyGoogleIdToken(t, env.GOOGLE_CLIENT_ID));
  const profile = await verify(body.idToken);
  const settings = await getSettings(db);
  let user = await first(db, "SELECT * FROM users WHERE google_sub = ?", profile.sub);
  const ts = nowIso();
  if (!user) {
    if (settings.registration_closed) throw forbidden("現在、新規登録は停止されています");
    const r = await run(db,
      "INSERT INTO users (google_sub, email, name, avatar, role, banned, created_at, last_login_at) VALUES (?,?,?,?, 'editor', 0, ?, ?)",
      profile.sub, profile.email, profile.name, profile.avatar, ts, ts);
    user = await first(db, "SELECT * FROM users WHERE id = ?", r.meta.last_row_id);
    await audit(db, user.id, "user.register", "user:" + user.id);
  } else {
    await run(db, "UPDATE users SET email = ?, name = ?, avatar = ?, last_login_at = ? WHERE id = ?",
      profile.email, profile.name || user.name, profile.avatar || user.avatar, ts, user.id);
    user = await first(db, "SELECT * FROM users WHERE id = ?", user.id);
  }
  if (user.banned) throw forbidden("このアカウントは停止されています");
  const token = randomToken();
  const expires = new Date(Date.now() + 30 * 86400_000).toISOString();
  await run(db, "INSERT INTO sessions (user_id, token_hash, expires_at, created_at) VALUES (?,?,?,?)",
    user.id, await sha256Hex(token), expires, ts);
  return { token, expiresAt: expires, user: { ...publicUser(user), email: user.email } };
}

async function handleClaimAdmin(db, env, request, user) {
  requireWritable(user);
  await checkRateLimit(db, "claim:" + user.id + ":" + clientIp(request), rateLimit(env, "CLAIM", 5), 3600);
  const existing = await first(db, "SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (existing) throw new ApiError(409, "already_claimed", "管理者は既に設定されています");
  if (!env.ADMIN_SETUP_CODE_HASH) throw new ApiError(503, "not_configured", "管理者セットアップが未設定です");
  const body = await readJson(request);
  const code = str(body.code, 200, "セットアップコード", { required: true });
  const hash = await sha256Hex(code);
  if (!timingSafeEqual(hash, String(env.ADMIN_SETUP_CODE_HASH).toLowerCase())) {
    await audit(db, user.id, "admin.claim_failed", "user:" + user.id);
    throw forbidden("セットアップコードが違います");
  }
  // 二重claim防止: 管理者がいない場合のみ更新（競合時は changes=0）
  const r = await run(db,
    "UPDATE users SET role = 'admin' WHERE id = ? AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')", user.id);
  if (!r.meta.changes) throw new ApiError(409, "already_claimed", "管理者は既に設定されています");
  await audit(db, user.id, "admin.claim", "user:" + user.id);
  const updated = await first(db, "SELECT * FROM users WHERE id = ?", user.id);
  return { user: { ...publicUser(updated), email: updated.email } };
}

async function listPages(db, user, url) {
  const q = (url.searchParams.get("q") || "").trim().slice(0, 200);
  const type = url.searchParams.get("type") || "";
  const tag = (url.searchParams.get("tag") || "").trim();
  const category = (url.searchParams.get("category") || "").trim();
  const statusParam = url.searchParams.get("status") || "";
  const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10) || 50));
  const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10) || 0);
  if (type && !PAGE_TYPES.includes(type)) throw bad("ページ種別が不正です");
  if (statusParam && !["draft", "published"].includes(statusParam)) throw bad("状態が不正です");
  if (statusParam === "draft" && !user) throw unauthorized();

  let rows = await all(db,
    `SELECT p.*, COALESCE(r.score, 0) AS rating_score, COALESCE(r.cnt, 0) AS rating_count
     FROM pages p
     LEFT JOIN (SELECT page_id, SUM(value) AS score, COUNT(*) AS cnt
                FROM page_ratings GROUP BY page_id) r ON r.page_id = p.id
     WHERE p.deleted = 0 ORDER BY p.updated_at DESC LIMIT 1000`);
  rows = rows.filter((r) => canViewPage(user, r));
  if (statusParam) rows = rows.filter((r) => r.status === statusParam);
  else if (!isModOrAdmin(user)) rows = rows.filter((r) => r.status === "published" || (user && r.created_by === user.id));
  if (type) rows = rows.filter((r) => r.type === type);
  if (tag) rows = rows.filter((r) => parseJsonSafe(r.tags, []).includes(tag));
  if (category) rows = rows.filter((r) => parseJsonSafe(r.categories, []).includes(category));
  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter((r) => [r.slug, r.title, r.summary, r.body, r.structured, r.tags]
      .join("\n").toLowerCase().includes(needle));
  }
  // XXX-SS番号順（level は designation の数値で自然順、それ以外は更新順を維持）
  if (url.searchParams.get("sort") === "ss") {
    const num = (r) => {
      const d = parseJsonSafe(r.structured, {}).designation || r.slug;
      const m = String(d).match(/(\d+)/);
      return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
    };
    rows.sort((a, b) => num(a) - num(b) || a.title.localeCompare(b.title, "ja"));
  }
  const total = rows.length;
  return { pages: rows.slice(offset, offset + limit).map((r) => serializePage(r)), total, limit, offset };
}

async function createPage(db, env, user, body) {
  await assertCanEdit(db, user, null);
  await checkRateLimit(db, "write:" + user.id, rateLimit(env, "WRITE", 120), 3600);
  const slug = validateSlug(str(body.slug, 80, "スラッグ", { required: true }));
  if (PAGE_ALIASES[slug]) throw new ApiError(409, "slug_reserved", "そのスラッグは旧URL互換用に予約されています");
  const input = validatePageInput(body);
  const existing = await getPageRow(db, slug);
  if (existing) throw new ApiError(409, "slug_exists", "そのスラッグのページは既に存在します");
  // XXX-SS番号（designation）の重複チェック
  if (input.type === "level" && input.structured.designation) {
    const norm = normalizeDesignation(input.structured.designation);
    const levels = await all(db, "SELECT slug, structured FROM pages WHERE type = 'level' AND deleted = 0");
    const dup = levels.find((r) => normalizeDesignation(parseJsonSafe(r.structured, {}).designation) === norm);
    if (dup) throw new ApiError(409, "designation_exists", "その階層番号は既に使われています: " + dup.slug);
  }
  const ts = nowIso();
  const r = await run(db,
    `INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_by, updated_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    slug, input.type, input.title, input.summary, input.body, JSON.stringify(input.structured),
    JSON.stringify(input.tags), JSON.stringify(input.categories), input.status, input.status_label,
    user.id, user.id, ts, ts);
  const row = await first(db, "SELECT * FROM pages WHERE id = ?", r.meta.last_row_id);
  await insertRevision(db, row, user.id, body.editSummary || "新規作成");
  await audit(db, user.id, "page.create", "page:" + slug);
  return serializePage(row, { detail: true });
}

async function updatePage(db, env, user, slug, body) {
  const row = await getPageRow(db, resolveSlug(slug));
  if (!row) throw notFound("ページが見つかりません");
  await assertCanEdit(db, user, row);
  await checkRateLimit(db, "write:" + user.id, rateLimit(env, "WRITE", 120), 3600);
  const input = validatePageInput({ ...pageSnapshot(row), ...body, statusLabel: body.statusLabel ?? row.status_label });
  if (input.type === "level" && input.structured.designation) {
    const norm = normalizeDesignation(input.structured.designation);
    const levels = await all(db, "SELECT slug, structured FROM pages WHERE type = 'level' AND deleted = 0 AND id != ?", row.id);
    const dup = levels.find((r) => normalizeDesignation(parseJsonSafe(r.structured, {}).designation) === norm);
    if (dup) throw new ApiError(409, "designation_exists", "その階層番号は既に使われています: " + dup.slug);
  }
  await run(db,
    `UPDATE pages SET type=?, title=?, summary=?, body=?, structured=?, tags=?, categories=?, status=?, status_label=?, updated_by=?, updated_at=? WHERE id=?`,
    input.type, input.title, input.summary, input.body, JSON.stringify(input.structured),
    JSON.stringify(input.tags), JSON.stringify(input.categories), input.status, input.status_label,
    user.id, nowIso(), row.id);
  const updated = await first(db, "SELECT * FROM pages WHERE id = ?", row.id);
  await insertRevision(db, updated, user.id, body.editSummary || "編集");
  await audit(db, user.id, "page.update", "page:" + updated.slug);
  return serializePage(updated, { detail: true });
}

async function revertPage(db, env, user, slug, body) {
  const row = await getPageRow(db, resolveSlug(slug));
  if (!row) throw notFound("ページが見つかりません");
  await assertCanEdit(db, user, row);
  const revisionId = parseInt(body.revisionId, 10);
  if (!Number.isFinite(revisionId)) throw bad("リビジョンIDが不正です");
  const rev = await first(db, "SELECT * FROM revisions WHERE id = ? AND page_id = ?", revisionId, row.id);
  if (!rev) throw notFound("リビジョンが見つかりません");
  const snap = parseJsonSafe(rev.snapshot, null);
  if (!snap) throw bad("リビジョンの内容が壊れています");
  await run(db,
    `UPDATE pages SET type=?, title=?, summary=?, body=?, structured=?, tags=?, categories=?, status=?, status_label=?, updated_by=?, updated_at=? WHERE id=?`,
    snap.type, snap.title, snap.summary || "", snap.body || "", JSON.stringify(snap.structured || {}),
    JSON.stringify(snap.tags || []), JSON.stringify(snap.categories || []), snap.status || "published",
    snap.statusLabel || "", user.id, nowIso(), row.id);
  const updated = await first(db, "SELECT * FROM pages WHERE id = ?", row.id);
  await insertRevision(db, updated, user.id, body.editSummary || ("リビジョン #" + revisionId + " へ差し戻し"));
  await audit(db, user.id, "page.revert", "page:" + updated.slug, "revision:" + revisionId);
  return serializePage(updated, { detail: true });
}

// ---- ページ評価（[[module Rate]]） ----
async function getRating(db, pageId, user) {
  const agg = await first(db,
    "SELECT COALESCE(SUM(value), 0) AS score, COUNT(*) AS cnt FROM page_ratings WHERE page_id = ?",
    pageId);
  let myVote = 0;
  if (user) {
    const mine = await first(db,
      "SELECT value FROM page_ratings WHERE page_id = ? AND user_id = ?", pageId, user.id);
    myVote = mine ? mine.value : 0;
  }
  return { score: agg.score, count: agg.cnt, myVote };
}
async function handleRating(db, env, request, user, slug) {
  const row = await getPageRow(db, resolveSlug(slug));
  if (!row || !canViewPage(user, row)) throw notFound("ページが見つかりません");
  if (request.method === "GET") return getRating(db, row.id, user);
  requireWritable(user);
  await checkRateLimit(db, "rate:" + user.id, rateLimit(env, "RATE", 120), 3600);
  let value = 0;
  if (request.method === "POST") {
    const body = await readJson(request);
    value = body.value;
    if (![1, -1, 0].includes(value)) throw bad("評価は +1 / -1 / 0（取消）で指定してください");
  }
  const ts = nowIso();
  if (value === 0) {
    await run(db, "DELETE FROM page_ratings WHERE page_id = ? AND user_id = ?", row.id, user.id);
  } else {
    await run(db,
      `INSERT INTO page_ratings (page_id, user_id, value, created_at, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(page_id, user_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      row.id, user.id, value, ts, ts);
  }
  return getRating(db, row.id, user);
}

// ---- メディア（画像） ----
// 保存先は Cloudflare KV（binding: IMAGES）を第一候補とし、
// R2 binding に差し替えても動くよう薄く抽象化している。
export function getMediaStore(env) {
  const store = env.IMAGES;
  if (!store) return null;
  return {
    async put(key, bytes, contentType) {
      // KV: put(key, value, {metadata}) / R2: put(key, value, {httpMetadata})
      try { await store.put(key, bytes, { metadata: { contentType } }); }
      catch { await store.put(key, bytes, { httpMetadata: { contentType } }); }
    },
    async get(key) {
      const v = await store.get(key, { type: "arrayBuffer" }).catch(() => store.get(key));
      if (!v) return null;
      if (v instanceof ArrayBuffer) return v;
      if (typeof v.arrayBuffer === "function") return v.arrayBuffer(); // R2 object
      if (v.body) return new Response(v.body).arrayBuffer();
      return null;
    },
    async delete(key) { await store.delete(key); },
  };
}
export function sniffImageType(bytes) {
  const b = new Uint8Array(bytes.slice(0, 16));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return { mime: "image/gif", ext: "gif" };
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP")
    return { mime: "image/webp", ext: "webp" };
  if (String.fromCharCode(...b.slice(4, 8)) === "ftyp" && ["avif", "avis"].includes(String.fromCharCode(...b.slice(8, 12))))
    return { mime: "image/avif", ext: "avif" };
  return null; // SVG等はXSS回避のため拒否
}
function sanitizeMediaName(original, ext) {
  let base = String(original || "image").replace(/\.[^.]*$/, "")
    .normalize("NFKC").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  if (!base) base = "image";
  return base + "." + ext;
}
function serializeMedia(row) {
  return {
    id: row.id, name: row.name, originalName: row.original_name, mime: row.mime, size: row.size,
    description: row.description, license: row.license, deleted: !!row.deleted, createdAt: row.created_at,
    uploader: row.uploader_id ? { id: row.uploader_id, name: row.uploader_name || "不明", avatar: row.uploader_avatar || "" } : null,
    url: "/media/" + encodeURIComponent(row.name),
    syntax: `[[include component:image-block |name=${row.name} |caption=${String(row.description || "").replace(/[|\]]/g, "")} |width=300px |align=right]]`,
  };
}
async function handleMediaUpload(db, env, request, user) {
  requireWritable(user);
  const settings = await getSettings(db);
  if (settings.registration_closed && !isModOrAdmin(user)) throw forbidden("現在、新規登録停止中のためアップロードできません");
  const store = getMediaStore(env);
  if (!store) throw new ApiError(503, "not_configured", "画像ストレージ（KV）が未設定です");
  await checkRateLimit(db, "media:" + user.id, rateLimit(env, "MEDIA", 30), 3600);
  const dailyLimit = rateLimit(env, "MEDIA_DAILY", 20);
  const today = nowIso().slice(0, 10);
  const todayCount = await first(db,
    "SELECT COUNT(*) AS n FROM media WHERE uploader_id = ? AND substr(created_at,1,10) = ?", user.id, today);
  if (todayCount.n >= dailyLimit) throw new ApiError(429, "rate_limited", `1日のアップロード上限（${dailyLimit}件）に達しました`);

  let form;
  try { form = await request.formData(); } catch { throw bad("multipart/form-data で送信してください"); }
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function") throw bad("ファイルがありません");
  const maxBytes = 5 * 1024 * 1024;
  if (file.size > maxBytes) throw bad("ファイルが大きすぎます（最大5MB）");
  if (file.size === 0) throw bad("ファイルが空です");
  const bytes = await file.arrayBuffer();
  const sniffed = sniffImageType(bytes);
  if (!sniffed) throw bad("対応していない形式です（JPEG/PNG/WebP/GIF/AVIFのみ。SVGは不可）");
  const description = str(form.get("description") || "", 1000, "説明");
  const license = str(form.get("license") || "", 500, "ライセンス/出典メモ");

  let name = sanitizeMediaName(file.name, sniffed.ext);
  for (let i = 2; await first(db, "SELECT id FROM media WHERE name = ?", name); i++) {
    name = sanitizeMediaName(file.name, sniffed.ext).replace(/(\.[^.]+)$/, "-" + i + "$1");
    if (i > 100) throw new ApiError(409, "name_conflict", "ファイル名が重複しすぎています");
  }
  await store.put("media:" + name, bytes, sniffed.mime);
  const ts = nowIso();
  try {
    const r = await run(db,
      "INSERT INTO media (name, original_name, mime, size, uploader_id, description, license, created_at) VALUES (?,?,?,?,?,?,?,?)",
      name, String(file.name || "").slice(0, 200), sniffed.mime, bytes.byteLength, user.id, description, license, ts);
    await audit(db, user.id, "media.upload", "media:" + name, bytes.byteLength + " bytes");
    const row = await first(db,
      `SELECT m.*, u.name AS uploader_name, u.avatar AS uploader_avatar FROM media m
       JOIN users u ON u.id = m.uploader_id WHERE m.id = ?`, r.meta.last_row_id);
    return serializeMedia(row);
  } catch (e) {
    await store.delete("media:" + name).catch(() => {});
    throw e;
  }
}
async function serveMedia(db, env, request, name) {
  const row = await first(db, "SELECT * FROM media WHERE name = ? AND deleted = 0", name);
  if (!row) return json(request, 404, { error: { code: "not_found", message: "画像が見つかりません" } });
  const store = getMediaStore(env);
  const bytes = store ? await store.get("media:" + name) : null;
  if (!bytes) return json(request, 404, { error: { code: "not_found", message: "画像データが見つかりません" } });
  return new Response(bytes, {
    headers: {
      "Content-Type": row.mime,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Disposition": "inline",
      ...corsHeaders(request),
    },
  });
}

export async function handleRequest(request, env, deps = {}) {
  const db = env.DB;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  try {
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request) });
    if (!db) throw new ApiError(503, "not_configured", "データベースが未設定です");
    const user = await getSessionUser(db, request);
    const seg = path.split("/").filter(Boolean).map(decodeURIComponent);
    // seg[0] === 'api'
    if (seg[0] === "media" && method === "GET" && seg.length === 2) {
      return serveMedia(db, env, request, seg[1]);
    }
    if (seg[0] !== "api") throw notFound();
    const rest = seg.slice(1);

    if (method === "GET" && rest.join("/") === "health") {
      return json(request, 200, { ok: true, service: "backrooms-wiki-api" });
    }
    if (method === "GET" && rest.join("/") === "site") {
      const settings = await getSettings(db);
      const admin = await first(db, "SELECT id FROM users WHERE role = 'admin' LIMIT 1");
      const counts = await first(db,
        `SELECT (SELECT COUNT(*) FROM pages WHERE deleted=0 AND status='published') AS pages,
                (SELECT COUNT(*) FROM pages WHERE deleted=0 AND status='published' AND type='level') AS levels,
                (SELECT COUNT(*) FROM users) AS users,
                (SELECT COUNT(*) FROM comments WHERE deleted=0) AS comments`);
      return json(request, 200, {
        settings, adminClaimed: !!admin,
        googleConfigured: !!env.GOOGLE_CLIENT_ID,
        stats: counts,
      });
    }
    if (method === "POST" && rest.join("/") === "auth/google") {
      return json(request, 200, await handleAuthGoogle(db, env, request, deps));
    }
    if (method === "POST" && rest.join("/") === "auth/logout") {
      requireUser(user);
      const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/, "").trim();
      await run(db, "DELETE FROM sessions WHERE token_hash = ?", await sha256Hex(token));
      return json(request, 200, { ok: true });
    }
    if (method === "GET" && rest.join("/") === "me") {
      requireUser(user);
      return json(request, 200, { user: { ...publicUser(user), email: user.email } });
    }
    if (method === "POST" && rest.join("/") === "admin/claim") {
      return json(request, 200, await handleClaimAdmin(db, env, request, user));
    }

    // ---- ページ ----
    if (rest[0] === "pages") {
      if (method === "GET" && rest.length === 1) return json(request, 200, await listPages(db, user, url));
      if (method === "POST" && rest.length === 1) {
        requireWritable(user);
        return json(request, 201, { page: await createPage(db, env, user, await readJson(request)) });
      }
      const slug = rest[1];
      if (slug && method === "GET" && rest.length === 2) {
        const row = await getPageRow(db, resolveSlug(slug));
        if (!row || !canViewPage(user, row)) throw notFound("ページが見つかりません");
        const watched = user ? !!(await first(db, "SELECT 1 AS x FROM watchlist WHERE user_id=? AND page_id=?", user.id, row.id)) : false;
        const rating = await getRating(db, row.id, user);
        return json(request, 200, { page: { ...serializePage(row, { detail: true }), watching: watched, rating, ratingScore: rating.score, ratingCount: rating.count, aliasFrom: PAGE_ALIASES[slug] ? slug : null } });
      }
      if (slug && method === "PUT" && rest.length === 2) {
        requireWritable(user);
        return json(request, 200, { page: await updatePage(db, env, user, slug, await readJson(request)) });
      }
      if (slug && rest[2] === "rating" && ["GET", "POST", "DELETE"].includes(method)) {
        return json(request, 200, { rating: await handleRating(db, env, request, user, slug) });
      }
      if (slug && method === "POST" && rest[2] === "revert") {
        requireWritable(user);
        return json(request, 200, { page: await revertPage(db, env, user, slug, await readJson(request)) });
      }
      if (slug && method === "GET" && rest[2] === "revisions" && rest.length === 3) {
        const row = await getPageRow(db, resolveSlug(slug));
        if (!row || !canViewPage(user, row)) throw notFound("ページが見つかりません");
        const revs = await all(db,
          `SELECT r.id, r.summary, r.created_at, r.editor_id, u.name AS editor_name, u.avatar AS editor_avatar
           FROM revisions r LEFT JOIN users u ON u.id = r.editor_id
           WHERE r.page_id = ? ORDER BY r.id DESC LIMIT 200`, row.id);
        return json(request, 200, { revisions: revs.map((r) => ({
          id: r.id, summary: r.summary, createdAt: r.created_at,
          editor: r.editor_id ? { id: r.editor_id, name: r.editor_name || "不明", avatar: r.editor_avatar || "" } : null,
        })) });
      }
      if (slug && method === "GET" && rest[2] === "revisions" && rest.length === 4) {
        const row = await getPageRow(db, resolveSlug(slug));
        if (!row || !canViewPage(user, row)) throw notFound("ページが見つかりません");
        const rev = await first(db, "SELECT * FROM revisions WHERE id = ? AND page_id = ?", parseInt(rest[3], 10), row.id);
        if (!rev) throw notFound("リビジョンが見つかりません");
        return json(request, 200, { revision: {
          id: rev.id, summary: rev.summary, createdAt: rev.created_at, editorId: rev.editor_id,
          snapshot: parseJsonSafe(rev.snapshot, {}),
        } });
      }
    }
    if (method === "GET" && rest.join("/") === "recent") {
      const rows = await all(db,
        `SELECT r.id, r.summary, r.created_at, p.slug, p.title, p.type, u.id AS editor_id, u.name AS editor_name, u.avatar AS editor_avatar
         FROM revisions r JOIN pages p ON p.id = r.page_id LEFT JOIN users u ON u.id = r.editor_id
         WHERE p.deleted = 0 AND p.status = 'published' ORDER BY r.id DESC LIMIT 100`);
      return json(request, 200, { recent: rows.map((r) => ({
        revisionId: r.id, summary: r.summary, createdAt: r.created_at,
        page: { slug: r.slug, title: r.title, type: r.type },
        editor: r.editor_id ? { id: r.editor_id, name: r.editor_name || "不明", avatar: r.editor_avatar || "" } : null,
      })) });
    }
    if (method === "GET" && (rest.join("/") === "categories" || rest.join("/") === "tags")) {
      const key = rest[0];
      const rows = await all(db, "SELECT tags, categories FROM pages WHERE deleted=0 AND status='published'");
      const counts = new Map();
      for (const r of rows) for (const v of parseJsonSafe(r[key], [])) counts.set(v, (counts.get(v) || 0) + 1);
      return json(request, 200, { [key]: [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count) });
    }

    // ---- コメント（トーク） ----
    if (rest[0] === "comments") {
      if (method === "GET" && rest.length === 1) {
        const slug = url.searchParams.get("page") || "";
        const row = await getPageRow(db, resolveSlug(slug));
        if (!row || !canViewPage(user, row)) throw notFound("ページが見つかりません");
        const rows = await all(db,
          `SELECT c.*, u.name AS author_name, u.avatar AS author_avatar, u.role AS author_role
           FROM comments c JOIN users u ON u.id = c.author_id
           WHERE c.page_id = ? AND c.deleted = 0 ORDER BY c.id ASC LIMIT 500`, row.id);
        return json(request, 200, { comments: rows.map((c) => ({
          id: c.id, body: c.body, createdAt: c.created_at,
          author: { id: c.author_id, name: c.author_name, avatar: c.author_avatar, role: c.author_role },
        })) });
      }
      if (method === "POST" && rest.length === 1) {
        requireWritable(user);
        const settings = await getSettings(db);
        if (settings.comments_closed && !isModOrAdmin(user)) throw forbidden("現在、コメントは停止されています");
        await checkRateLimit(db, "comment:" + user.id, rateLimit(env, "COMMENT", 30), 3600);
        const body = await readJson(request);
        const row = await getPageRow(db, resolveSlug(str(body.page, 80, "ページ", { required: true })));
        if (!row || !canViewPage(user, row)) throw notFound("ページが見つかりません");
        const text = str(body.body, LIMITS.comment, "コメント", { required: true });
        const ts = nowIso();
        const r = await run(db, "INSERT INTO comments (page_id, author_id, body, created_at, updated_at) VALUES (?,?,?,?,?)",
          row.id, user.id, text, ts, ts);
        return json(request, 201, { comment: { id: r.meta.last_row_id, body: text, createdAt: ts, author: publicUser(user) } });
      }
      if (method === "DELETE" && rest.length === 2) {
        requireWritable(user);
        const c = await first(db, "SELECT * FROM comments WHERE id = ?", parseInt(rest[1], 10));
        if (!c || c.deleted) throw notFound("コメントが見つかりません");
        if (c.author_id !== user.id && !isModOrAdmin(user)) throw forbidden("自分のコメントか、モデレーター以上のみ削除できます");
        await run(db, "UPDATE comments SET deleted = 1, updated_at = ? WHERE id = ?", nowIso(), c.id);
        await audit(db, user.id, "comment.delete", "comment:" + c.id);
        return json(request, 200, { ok: true });
      }
    }

    // ---- 通報 ----
    if (method === "POST" && rest.join("/") === "reports") {
      requireWritable(user);
      await checkRateLimit(db, "report:" + user.id, rateLimit(env, "REPORT", 20), 86400);
      const body = await readJson(request);
      if (!["page", "comment", "user", "media"].includes(body.targetType)) throw bad("通報対象が不正です");
      const targetId = str(String(body.targetId ?? ""), 100, "通報対象", { required: true });
      const reason = str(body.reason, LIMITS.reason, "通報理由", { required: true });
      const ts = nowIso();
      const r = await run(db,
        "INSERT INTO reports (target_type, target_id, reporter_id, reason, created_at, updated_at) VALUES (?,?,?,?,?,?)",
        body.targetType, targetId, user.id, reason, ts, ts);
      return json(request, 201, { report: { id: r.meta.last_row_id, status: "open" } });
    }

    // ---- ウォッチリスト ----
    if (rest[0] === "watchlist") {
      requireWritable(user);
      if (method === "GET" && rest.length === 1) {
        const rows = await all(db,
          `SELECT p.* FROM watchlist w JOIN pages p ON p.id = w.page_id
           WHERE w.user_id = ? AND p.deleted = 0 ORDER BY p.updated_at DESC`, user.id);
        return json(request, 200, { pages: rows.filter((r) => canViewPage(user, r)).map((r) => serializePage(r)) });
      }
      if ((method === "POST" || method === "DELETE") && rest.length === 2) {
        const row = await getPageRow(db, resolveSlug(rest[1]));
        if (!row || !canViewPage(user, row)) throw notFound("ページが見つかりません");
        if (method === "POST") {
          await run(db, "INSERT OR IGNORE INTO watchlist (user_id, page_id, created_at) VALUES (?,?,?)", user.id, row.id, nowIso());
        } else {
          await run(db, "DELETE FROM watchlist WHERE user_id = ? AND page_id = ?", user.id, row.id);
        }
        return json(request, 200, { ok: true, watching: method === "POST" });
      }
    }

    // ---- ユーザー公開プロフィール ----
    if (method === "GET" && rest[0] === "users" && rest.length === 2) {
      const target = await first(db, "SELECT * FROM users WHERE id = ?", parseInt(rest[1], 10));
      if (!target) throw notFound("ユーザーが見つかりません");
      const contribs = await all(db,
        `SELECT r.id, r.summary, r.created_at, p.slug, p.title, p.type
         FROM revisions r JOIN pages p ON p.id = r.page_id
         WHERE r.editor_id = ? AND p.deleted = 0 AND p.status = 'published'
         ORDER BY r.id DESC LIMIT 100`, target.id);
      const commentCount = await first(db, "SELECT COUNT(*) AS n FROM comments WHERE author_id = ? AND deleted = 0", target.id);
      return json(request, 200, {
        user: publicUser(target),
        contributions: contribs.map((r) => ({ revisionId: r.id, summary: r.summary, createdAt: r.created_at, page: { slug: r.slug, title: r.title, type: r.type } })),
        commentCount: commentCount.n,
      });
    }


    // ---- メディア（画像） ----
    if (rest[0] === "media") {
      if (method === "POST" && rest.length === 1) {
        return json(request, 201, { media: await handleMediaUpload(db, env, request, user) });
      }
      if (method === "GET" && rest.length === 1) {
        const q = (url.searchParams.get("q") || "").trim().slice(0, 200);
        let rows = await all(db,
          `SELECT m.*, u.name AS uploader_name, u.avatar AS uploader_avatar FROM media m
           JOIN users u ON u.id = m.uploader_id WHERE m.deleted = 0 ORDER BY m.id DESC LIMIT 500`);
        if (q) { const n = q.toLowerCase(); rows = rows.filter((r) => (r.name + r.description + r.license).toLowerCase().includes(n)); }
        return json(request, 200, { media: rows.map(serializeMedia) });
      }
      if (method === "GET" && rest.length === 2) {
        const row = await first(db,
          `SELECT m.*, u.name AS uploader_name, u.avatar AS uploader_avatar FROM media m
           JOIN users u ON u.id = m.uploader_id WHERE m.name = ? AND m.deleted = 0`, rest[1]);
        if (!row) throw notFound("画像が見つかりません");
        return json(request, 200, { media: serializeMedia(row) });
      }
      if (method === "DELETE" && rest.length === 2) {
        requireWritable(user);
        const row = await first(db, "SELECT * FROM media WHERE name = ?", rest[1]);
        if (!row || row.deleted) throw notFound("画像が見つかりません");
        if (row.uploader_id !== user.id && !isModOrAdmin(user)) throw forbidden("アップロード者本人かモデレーター以上のみ削除できます");
        await run(db, "UPDATE media SET deleted = 1 WHERE id = ?", row.id);
        const store = getMediaStore(env);
        if (store) await store.delete("media:" + row.name).catch(() => {});
        await audit(db, user.id, "media.delete", "media:" + row.name);
        return json(request, 200, { ok: true });
      }
    }

    // ---- 管理 / モデレーション ----
    if (rest[0] === "admin") {
      if (method === "GET" && rest[1] === "stats") {
        requireMod(user);
        const s = await first(db,
          `SELECT (SELECT COUNT(*) FROM pages WHERE deleted=0) AS pages,
                  (SELECT COUNT(*) FROM pages WHERE deleted=1) AS deletedPages,
                  (SELECT COUNT(*) FROM pages WHERE status='draft' AND deleted=0) AS drafts,
                  (SELECT COUNT(*) FROM users) AS users,
                  (SELECT COUNT(*) FROM users WHERE banned=1) AS bannedUsers,
                  (SELECT COUNT(*) FROM comments WHERE deleted=0) AS comments,
                  (SELECT COUNT(*) FROM reports WHERE status='open') AS openReports,
                  (SELECT COUNT(*) FROM revisions) AS revisions,
                  (SELECT COUNT(*) FROM media WHERE deleted=0) AS media,
                  (SELECT COALESCE(SUM(size),0) FROM media WHERE deleted=0) AS mediaBytes`);
        return json(request, 200, { stats: s });
      }
      if (method === "GET" && rest[1] === "reports") {
        requireMod(user);
        const status = url.searchParams.get("status") || "open";
        if (!["open", "resolved", "rejected", "all"].includes(status)) throw bad("状態が不正です");
        const rows = status === "all"
          ? await all(db, `SELECT r.*, u.name AS reporter_name FROM reports r JOIN users u ON u.id=r.reporter_id ORDER BY r.id DESC LIMIT 200`)
          : await all(db, `SELECT r.*, u.name AS reporter_name FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status=? ORDER BY r.id DESC LIMIT 200`, status);
        return json(request, 200, { reports: rows.map((r) => ({
          id: r.id, targetType: r.target_type, targetId: r.target_id, reason: r.reason,
          status: r.status, createdAt: r.created_at,
          reporter: { id: r.reporter_id, name: r.reporter_name },
        })) });
      }
      if (method === "PUT" && rest[1] === "reports" && rest[2]) {
        requireMod(user);
        const body = await readJson(request);
        if (!["open", "resolved", "rejected"].includes(body.status)) throw bad("状態が不正です");
        const r = await run(db, "UPDATE reports SET status=?, handled_by=?, updated_at=? WHERE id=?",
          body.status, user.id, nowIso(), parseInt(rest[2], 10));
        if (!r.meta.changes) throw notFound("通報が見つかりません");
        await audit(db, user.id, "report." + body.status, "report:" + rest[2]);
        return json(request, 200, { ok: true });
      }
      if (method === "GET" && rest[1] === "users") {
        requireMod(user);
        const rows = await all(db, "SELECT * FROM users ORDER BY id ASC LIMIT 500");
        return json(request, 200, { users: rows.map((u) => ({
          ...publicUser(u), lastLoginAt: u.last_login_at,
          ...(isAdmin(user) ? { email: u.email } : {}),
        })) });
      }
      if (method === "PUT" && rest[1] === "users" && rest[2]) {
        requireMod(user);
        const target = await first(db, "SELECT * FROM users WHERE id = ?", parseInt(rest[2], 10));
        if (!target) throw notFound("ユーザーが見つかりません");
        const body = await readJson(request);
        if (target.role === "admin") throw forbidden("管理者は変更できません");
        if (body.role !== undefined) {
          requireAdmin(user);
          if (!["moderator", "editor"].includes(body.role)) throw bad("権限が不正です（管理者は増やせません）");
          await run(db, "UPDATE users SET role = ? WHERE id = ?", body.role, target.id);
          await audit(db, user.id, "user.role", "user:" + target.id, body.role);
        }
        if (body.banned !== undefined) {
          if (typeof body.banned !== "boolean") throw bad("banned が不正です");
          if (target.id === user.id) throw forbidden("自分自身は停止できません");
          await run(db, "UPDATE users SET banned = ? WHERE id = ?", body.banned ? 1 : 0, target.id);
          if (body.banned) await run(db, "DELETE FROM sessions WHERE user_id = ?", target.id);
          await audit(db, user.id, body.banned ? "user.ban" : "user.unban", "user:" + target.id);
        }
        const updated = await first(db, "SELECT * FROM users WHERE id = ?", target.id);
        return json(request, 200, { user: publicUser(updated) });
      }
      if (method === "GET" && rest[1] === "pages") {
        requireMod(user);
        const rows = await all(db, "SELECT * FROM pages ORDER BY updated_at DESC LIMIT 500");
        return json(request, 200, { pages: rows.map((r) => serializePage(r)) });
      }
      if (method === "PUT" && rest[1] === "pages" && rest[2]) {
        requireMod(user);
        const row = await getPageRow(db, resolveSlug(rest[2]));
        if (!row) throw notFound("ページが見つかりません");
        const body = await readJson(request);
        if (body.protected !== undefined) {
          if (typeof body.protected !== "boolean") throw bad("protected が不正です");
          await run(db, "UPDATE pages SET protected=?, updated_at=? WHERE id=?", body.protected ? 1 : 0, nowIso(), row.id);
          await audit(db, user.id, body.protected ? "page.protect" : "page.unprotect", "page:" + row.slug);
        }
        if (body.deleted !== undefined) {
          if (typeof body.deleted !== "boolean") throw bad("deleted が不正です");
          await run(db, "UPDATE pages SET deleted=?, updated_at=? WHERE id=?", body.deleted ? 1 : 0, nowIso(), row.id);
          await audit(db, user.id, body.deleted ? "page.delete" : "page.restore", "page:" + row.slug);
        }
        if (body.status !== undefined) {
          if (!["draft", "published"].includes(body.status)) throw bad("状態が不正です");
          await run(db, "UPDATE pages SET status=?, updated_at=? WHERE id=?", body.status, nowIso(), row.id);
          await audit(db, user.id, "page.status", "page:" + row.slug, body.status);
        }
        const updated = await first(db, "SELECT * FROM pages WHERE id = ?", row.id);
        return json(request, 200, { page: serializePage(updated, { detail: true }) });
      }

      if (method === "GET" && rest[1] === "media") {
        requireMod(user);
        const rows = await all(db,
          `SELECT m.*, u.name AS uploader_name, u.avatar AS uploader_avatar FROM media m
           JOIN users u ON u.id = m.uploader_id ORDER BY m.id DESC LIMIT 500`);
        const totalBytes = rows.filter((r) => !r.deleted).reduce((a, r) => a + r.size, 0);
        return json(request, 200, { media: rows.map(serializeMedia), totalBytes });
      }
      if (method === "PUT" && rest[1] === "settings") {
        requireAdmin(user);
        const body = await readJson(request);
        const allowed = {
          site_name: (v) => str(v, 100, "サイト名", { required: true }),
          announcement: (v) => str(v, 1000, "お知らせ"),
          edit_restricted_admin_only: (v) => { if (typeof v !== "boolean") throw bad("値が不正です"); return v; },
          registration_closed: (v) => { if (typeof v !== "boolean") throw bad("値が不正です"); return v; },
          comments_closed: (v) => { if (typeof v !== "boolean") throw bad("値が不正です"); return v; },
        };
        for (const [key, value] of Object.entries(body)) {
          if (!allowed[key]) throw bad("不明な設定です: " + key);
          const v = allowed[key](value);
          await run(db,
            "INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            key, JSON.stringify(v), nowIso());
        }
        await audit(db, user.id, "settings.update", "", Object.keys(body).join(","));
        return json(request, 200, { settings: await getSettings(db) });
      }
      if (method === "GET" && rest[1] === "audit") {
        requireMod(user);
        const rows = await all(db,
          `SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id
           ORDER BY a.id DESC LIMIT 200`);
        return json(request, 200, { audit: rows.map((r) => ({
          id: r.id, action: r.action, target: r.target, detail: r.detail, createdAt: r.created_at,
          actor: r.actor_id ? { id: r.actor_id, name: r.actor_name || "不明" } : null,
        })) });
      }
      if (method === "POST" && rest[1] === "claim") {
        return json(request, 200, await handleClaimAdmin(db, env, request, user));
      }
    }

    throw notFound("APIエンドポイントが見つかりません");
  } catch (e) {
    if (e instanceof ApiError) {
      return json(request, e.status, { error: { code: e.code, message: e.message } });
    }
    console.error(e);
    return json(request, 500, { error: { code: "internal", message: "サーバーエラーが発生しました" } });
  }
}

export default {
  fetch(request, env) { return handleRequest(request, env); },
};
