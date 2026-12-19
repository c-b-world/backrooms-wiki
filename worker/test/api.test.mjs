import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { handleRequest, normalizeDesignation, resolveSlug } from "../src/index.js";

// node:sqlite を D1 互換インターフェースで包む
function makeDb() {
  const sqlite = new DatabaseSync(":memory:");
  for (const f of readdirSync(new URL("../migrations/", import.meta.url)).sort()) {
    sqlite.exec(readFileSync(new URL("../migrations/" + f, import.meta.url), "utf8"));
  }
  sqlite.exec(readFileSync(new URL("../seed.sql", import.meta.url), "utf8"));
  return {
    prepare(sql) {
      let params = [];
      const stmt = {
        bind(...p) { params = p; return stmt; },
        async first() { return sqlite.prepare(sql).get(...params) ?? null; },
        async all() { return { results: sqlite.prepare(sql).all(...params) }; },
        async run() {
          const r = sqlite.prepare(sql).run(...params);
          return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
        },
      };
      return stmt;
    },
  };
}

const SETUP_CODE = "test-setup-code-1234";
let env, deps;
beforeEach(() => {
  const kv = new Map();
  env = {
    DB: makeDb(),
    IMAGES: {
      async put(k, v) { kv.set(k, v); },
      async get(k) { return kv.get(k) ?? null; },
      async delete(k) { kv.delete(k); },
    },
    GOOGLE_CLIENT_ID: "test-client-id",
    ADMIN_SETUP_CODE_HASH: createHash("sha256").update(SETUP_CODE).digest("hex"),
  };
  deps = {
    verifyGoogleToken: async (token) => {
      // token = "sub:email:name" 形式のテスト用偽トークン
      const [sub, email, name] = String(token).split(":");
      if (!sub || !email) throw Object.assign(new Error("bad"), { status: 401 });
      return { sub, email, name: name || sub, avatar: "" };
    },
  };
});

async function call(method, path, { token, body, origin } = {}) {
  const req = new Request("https://api.example" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(origin ? { Origin: origin } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await handleRequest(req, env, deps);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}
async function login(sub, name = sub) {
  const r = await call("POST", "/api/auth/google", { body: { idToken: `${sub}:${sub}@example.com:${name}` } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}

test("公開読み取り: シード階層がXXX-SS形式で並び、旧slugでも読める", async () => {
  const r = await call("GET", "/api/pages?type=level&sort=ss");
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.pages.map((p) => p.slug), ["level-100-ss", "level-147-ss", "level-365-ss"]);
  assert.deepEqual(r.data.pages.map((p) => p.structured.designation),
    ["Level 100-SS", "Level 147-SS", "Level 365-SS"]);
  const old = await call("GET", "/api/pages/level-147");
  assert.equal(old.status, 200);
  assert.equal(old.data.page.slug, "level-147-ss");
  assert.equal(old.data.page.aliasFrom, "level-147");
  assert.equal(resolveSlug("level-hitoame"), "level-100-ss");
  assert.equal(normalizeDesignation("Level 147-SS"), normalizeDesignation("147ss"));
});

test("検索・カテゴリ・タグ・最近の更新・サイト情報", async () => {
  assert.ok((await call("GET", "/api/pages?q=" + encodeURIComponent("待合室"))).data.total >= 1);
  assert.ok((await call("GET", "/api/pages?category=" + encodeURIComponent("実体"))).data.total >= 5);
  assert.ok((await call("GET", "/api/pages?tag=" + encodeURIComponent("待合室"))).data.total >= 1);
  assert.ok((await call("GET", "/api/recent")).data.recent.length >= 14);
  const site = await call("GET", "/api/site");
  assert.equal(site.data.adminClaimed, false);
  assert.equal(site.data.stats.levels, 3);
  assert.ok((await call("GET", "/api/categories")).data.categories.length >= 4);
});

test("未ログインでは書き込めない", async () => {
  assert.equal((await call("POST", "/api/pages", { body: { slug: "x", type: "general", title: "t" } })).status, 401);
  assert.equal((await call("POST", "/api/comments", { body: { page: "level-147-ss", body: "hi" } })).status, 401);
  assert.equal((await call("GET", "/api/admin/stats")).status, 401);
});

test("管理者claim: 正しいコードで1回だけ。以後は不可", async () => {
  const owner = await login("owner", "Owner");
  const other = await login("other", "Other");
  assert.equal((await call("POST", "/api/admin/claim", { token: owner.token, body: { code: "wrong" } })).status, 403);
  const ok = await call("POST", "/api/admin/claim", { token: owner.token, body: { code: SETUP_CODE } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, "admin");
  // 二度目は本人でも他人でも不可
  assert.equal((await call("POST", "/api/admin/claim", { token: other.token, body: { code: SETUP_CODE } })).status, 409);
  assert.equal((await call("GET", "/api/site")).data.adminClaimed, true);
  // 管理者を増やすことはできない
  const promote = await call("PUT", "/api/admin/users/" + other.user.id,
    { token: owner.token, body: { role: "admin" } });
  assert.equal(promote.status, 400);
});

test("ページ作成・編集・履歴・revert・SS番号重複", async () => {
  const ed = await login("editor1");
  const created = await call("POST", "/api/pages", { token: ed.token, body: {
    slug: "level-999-ss", type: "level", title: "テスト階層", summary: "s", body: "本文",
    structured: { designation: "Level 999-SS", danger: "Class 1" }, tags: ["テスト"], categories: ["階層"],
  }});
  assert.equal(created.status, 201, JSON.stringify(created.data));
  // designation 重複（表記ゆれ含む）
  const dup = await call("POST", "/api/pages", { token: ed.token, body: {
    slug: "level-999b-ss", type: "level", title: "重複", structured: { designation: "999ss" },
  }});
  assert.equal(dup.status, 409);
  // slug 重複・予約slug
  assert.equal((await call("POST", "/api/pages", { token: ed.token, body: { slug: "level-999-ss", type: "general", title: "x" } })).status, 409);
  assert.equal((await call("POST", "/api/pages", { token: ed.token, body: { slug: "level-147", type: "general", title: "x" } })).status, 409);
  // 編集 → 履歴2件 → revert
  const edited = await call("PUT", "/api/pages/level-999-ss", { token: ed.token, body: { title: "改題", editSummary: "改題した" } });
  assert.equal(edited.data.page.title, "改題");
  const hist = await call("GET", "/api/pages/level-999-ss/revisions");
  assert.equal(hist.data.revisions.length, 2);
  const firstRev = hist.data.revisions[1];
  const reverted = await call("POST", "/api/pages/level-999-ss/revert", { token: ed.token, body: { revisionId: firstRev.id } });
  assert.equal(reverted.data.page.title, "テスト階層");
  assert.equal((await call("GET", "/api/pages/level-999-ss/revisions")).data.revisions.length, 3);
});

test("下書きは本人とモデレーター以上だけ見える", async () => {
  const a = await login("a1"); const b = await login("b1");
  await call("POST", "/api/pages", { token: a.token, body: { slug: "draft-1", type: "general", title: "下書き", status: "draft" } });
  assert.equal((await call("GET", "/api/pages/draft-1")).status, 404);
  assert.equal((await call("GET", "/api/pages/draft-1", { token: b.token })).status, 404);
  assert.equal((await call("GET", "/api/pages/draft-1", { token: a.token })).status, 200);
  assert.equal((await call("PUT", "/api/pages/draft-1", { token: b.token, body: { title: "乗っ取り" } })).status, 403);
});

test("保護ページ・削除/復元・BAN・モデレーター任命", async () => {
  const owner = await login("owner");
  await call("POST", "/api/admin/claim", { token: owner.token, body: { code: SETUP_CODE } });
  const ed = await login("ed2"); const mod = await login("mod1");
  // モデレーター任命は管理者のみ
  assert.equal((await call("PUT", "/api/admin/users/" + mod.user.id, { token: ed.token, body: { role: "moderator" } })).status, 403);
  assert.equal((await call("PUT", "/api/admin/users/" + mod.user.id, { token: owner.token, body: { role: "moderator" } })).status, 200);
  // 保護
  await call("PUT", "/api/admin/pages/level-147-ss", { token: mod.token, body: { protected: true } });
  assert.equal((await call("PUT", "/api/pages/level-147-ss", { token: ed.token, body: { title: "荒らし" } })).status, 403);
  assert.equal((await call("PUT", "/api/pages/level-147-ss", { token: mod.token, body: { summary: "モデレーター編集" } })).status, 200);
  // 削除と復元
  await call("PUT", "/api/admin/pages/level-100-ss", { token: mod.token, body: { deleted: true } });
  assert.equal((await call("GET", "/api/pages/level-100-ss")).status, 404);
  await call("PUT", "/api/admin/pages/level-100-ss", { token: mod.token, body: { deleted: false } });
  assert.equal((await call("GET", "/api/pages/level-100-ss")).status, 200);
  // BAN: セッション失効＋書き込み不可、再ログインも不可
  await call("PUT", "/api/admin/users/" + ed.user.id, { token: mod.token, body: { banned: true } });
  assert.equal((await call("GET", "/api/me", { token: ed.token })).status, 401);
  assert.equal((await call("POST", "/api/auth/google", { body: { idToken: "ed2:ed2@example.com:ed2" } })).status, 403);
  // 管理者はBAN・変更できない
  assert.equal((await call("PUT", "/api/admin/users/" + owner.user.id, { token: mod.token, body: { banned: true } })).status, 403);
});

test("コメント・通報・ウォッチ・サイト設定", async () => {
  const owner = await login("owner");
  await call("POST", "/api/admin/claim", { token: owner.token, body: { code: SETUP_CODE } });
  const ed = await login("ed3");
  const c = await call("POST", "/api/comments", { token: ed.token, body: { page: "level-147-ss", body: "こわい" } });
  assert.equal(c.status, 201);
  assert.equal((await call("GET", "/api/comments?page=level-147")).data.comments.length, 1);
  // 他人のコメントは消せない、管理者は消せる
  const other = await login("ed4");
  assert.equal((await call("DELETE", "/api/comments/" + c.data.comment.id, { token: other.token })).status, 403);
  // 通報 → 管理キュー → 処理
  const rep = await call("POST", "/api/reports", { token: other.token, body: { targetType: "comment", targetId: String(c.data.comment.id), reason: "荒らし" } });
  assert.equal(rep.status, 201);
  assert.equal((await call("GET", "/api/admin/reports", { token: ed.token })).status, 403);
  const queue = await call("GET", "/api/admin/reports", { token: owner.token });
  assert.equal(queue.data.reports.length, 1);
  await call("PUT", "/api/admin/reports/" + rep.data.report.id, { token: owner.token, body: { status: "resolved" } });
  assert.equal((await call("GET", "/api/admin/reports", { token: owner.token })).data.reports.length, 0);
  assert.equal((await call("DELETE", "/api/comments/" + c.data.comment.id, { token: owner.token })).status, 200);
  // ウォッチ
  await call("POST", "/api/watchlist/level-365-ss", { token: ed.token });
  assert.equal((await call("GET", "/api/watchlist", { token: ed.token })).data.pages.length, 1);
  await call("DELETE", "/api/watchlist/level-365-ss", { token: ed.token });
  assert.equal((await call("GET", "/api/watchlist", { token: ed.token })).data.pages.length, 0);
  // サイト設定: 編集制限・コメント停止・新規登録停止
  await call("PUT", "/api/admin/settings", { token: owner.token, body: { comments_closed: true, announcement: "テストお知らせ" } });
  assert.equal((await call("POST", "/api/comments", { token: ed.token, body: { page: "level-147-ss", body: "x" } })).status, 403);
  assert.equal((await call("GET", "/api/site")).data.settings.announcement, "テストお知らせ");
  await call("PUT", "/api/admin/settings", { token: owner.token, body: { edit_restricted_admin_only: true } });
  assert.equal((await call("PUT", "/api/pages/level-365-ss", { token: ed.token, body: { summary: "x" } })).status, 403);
  await call("PUT", "/api/admin/settings", { token: owner.token, body: { registration_closed: true } });
  assert.equal((await call("POST", "/api/auth/google", { body: { idToken: "newbie:newbie@example.com:newbie" } })).status, 403);
  // 設定変更は管理者のみ
  assert.equal((await call("PUT", "/api/admin/settings", { token: ed.token, body: { announcement: "x" } })).status, 403);
  // 監査ログ
  assert.ok((await call("GET", "/api/admin/audit", { token: owner.token })).data.audit.length >= 3);
});

test("入力検証とレート制限とCORS", async () => {
  const ed = await login("ed5");
  assert.equal((await call("POST", "/api/pages", { token: ed.token, body: { slug: "Bad Slug!", type: "general", title: "x" } })).status, 400);
  assert.equal((await call("POST", "/api/pages", { token: ed.token, body: { slug: "ok-slug", type: "nope", title: "x" } })).status, 400);
  assert.equal((await call("POST", "/api/pages", { token: ed.token, body: { slug: "ok-slug", type: "general", title: "x".repeat(201) } })).status, 400);
  assert.equal((await call("POST", "/api/comments", { token: ed.token, body: { page: "level-147-ss", body: "" } })).status, 400);
  // レート制限（環境変数で上限を下げて確認）
  env.RATE_LIMIT_COMMENT = "2";
  const ed6 = await login("ed6");
  assert.equal((await call("POST", "/api/comments", { token: ed6.token, body: { page: "level-147-ss", body: "1" } })).status, 201);
  assert.equal((await call("POST", "/api/comments", { token: ed6.token, body: { page: "level-147-ss", body: "2" } })).status, 201);
  assert.equal((await call("POST", "/api/comments", { token: ed6.token, body: { page: "level-147-ss", body: "3" } })).status, 429);
  // CORS: 許可オリジンのみ反射
  const okOrigin = await call("GET", "/api/site", { origin: "https://c-b-world.github.io" });
  assert.equal(okOrigin.headers.get("Access-Control-Allow-Origin"), "https://c-b-world.github.io");
  const ngOrigin = await call("GET", "/api/site", { origin: "https://evil.example" });
  assert.equal(ngOrigin.headers.get("Access-Control-Allow-Origin"), null);
  const local = await call("GET", "/api/site", { origin: "http://localhost:8000" });
  assert.equal(local.headers.get("Access-Control-Allow-Origin"), "http://localhost:8000");
});

test("ユーザープロフィールにメールは含まれない", async () => {
  const ed = await login("ed7", "Editor Seven");
  await call("PUT", "/api/pages/level-365-ss", { token: ed.token, body: { summary: "更新した" } });
  const prof = await call("GET", "/api/users/" + ed.user.id);
  assert.equal(prof.status, 200);
  assert.equal(prof.data.user.email, undefined);
  assert.ok(prof.data.contributions.length >= 1);
  const me = await call("GET", "/api/me", { token: ed.token });
  assert.equal(me.data.user.email, "ed7@example.com");
});

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64");
async function upload(token, filename, bytes, type = "image/png", extra = {}) {
  const form = new FormData();
  form.append("file", new File([bytes], filename, { type }));
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  const req = new Request("https://api.example/api/media", {
    method: "POST",
    headers: token ? { Authorization: "Bearer " + token } : {},
    body: form,
  });
  const res = await handleRequest(req, env, deps);
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

test("画像アップロード・配信・一覧・削除", async () => {
  const ed = await login("uploader");
  assert.equal((await upload(null, "a.png", PNG_1PX)).status, 401);
  const up = await upload(ed.token, "待合室.png", PNG_1PX, "image/png",
    { description: "正面の人々", license: "自作" });
  assert.equal(up.status, 201, JSON.stringify(up.data));
  assert.equal(up.data.media.name, "待合室.png");
  assert.match(up.data.media.syntax, /\[\[include component:image-block \|name=待合室\.png \|caption=正面の人々 \|width=300px \|align=right\]\]/);
  // 同名は自動で連番
  const up2 = await upload(ed.token, "待合室.png", PNG_1PX);
  assert.equal(up2.data.media.name, "待合室-2.png");
  // 配信
  const served = await handleRequest(
    new Request("https://api.example/media/" + encodeURIComponent("待合室.png")), env, deps);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("Content-Type"), "image/png");
  assert.equal(served.headers.get("X-Content-Type-Options"), "nosniff");
  assert.match(served.headers.get("Cache-Control"), /immutable/);
  // 一覧・検索・詳細
  assert.equal((await call("GET", "/api/media")).data.media.length, 2);
  assert.equal((await call("GET", "/api/media?q=" + encodeURIComponent("正面"))).data.media.length, 1);
  assert.equal((await call("GET", "/api/media/" + encodeURIComponent("待合室.png"))).status, 200);
  // 他人は削除不可、本人は可、削除後は404
  const other = await login("other-up");
  assert.equal((await call("DELETE", "/api/media/" + encodeURIComponent("待合室.png"), { token: other.token })).status, 403);
  assert.equal((await call("DELETE", "/api/media/" + encodeURIComponent("待合室.png"), { token: ed.token })).status, 200);
  const gone = await handleRequest(
    new Request("https://api.example/media/" + encodeURIComponent("待合室.png")), env, deps);
  assert.equal(gone.status, 404);
});

test("画像検証: マジックバイト・SVG拒否・サイズ・日次上限", async () => {
  const ed = await login("uploader2");
  // 拡張子偽装（中身はテキスト）
  assert.equal((await upload(ed.token, "fake.png", Buffer.from("not an image"))).status, 400);
  // SVGは拒否
  assert.equal((await upload(ed.token, "x.svg", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "image/svg+xml")).status, 400);
  // JPEGマジックバイトは拡張子が違ってもjpgとして保存
  const jpg = await upload(ed.token, "photo.png", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]));
  assert.equal(jpg.status, 201);
  assert.match(jpg.data.media.name, /\.jpg$/);
  // 日次上限
  env.RATE_LIMIT_MEDIA_DAILY = "2";
  const ed2 = await login("uploader3");
  assert.equal((await upload(ed2.token, "1.png", PNG_1PX)).status, 201);
  assert.equal((await upload(ed2.token, "2.png", PNG_1PX)).status, 201);
  assert.equal((await upload(ed2.token, "3.png", PNG_1PX)).status, 429);
});

test("ページ評価（[[module Rate]]）: 1人1票・変更・取消・集計", async () => {
  const a = await login("rater-a");
  const b = await login("rater-b");
  // 未ログインは投票不可、集計は読める
  assert.equal((await call("POST", "/api/pages/level-147-ss/rating", { body: { value: 1 } })).status, 401);
  const initial = await call("GET", "/api/pages/level-147-ss/rating");
  assert.deepEqual(initial.data.rating, { score: 0, count: 0, myVote: 0 });
  // +1 投票
  let r = await call("POST", "/api/pages/level-147-ss/rating", { token: a.token, body: { value: 1 } });
  assert.deepEqual(r.data.rating, { score: 1, count: 1, myVote: 1 });
  // 同じ人が -1 に変更しても票数は1のまま
  r = await call("POST", "/api/pages/level-147-ss/rating", { token: a.token, body: { value: -1 } });
  assert.deepEqual(r.data.rating, { score: -1, count: 1, myVote: -1 });
  // 別ユーザーが +1
  r = await call("POST", "/api/pages/level-147-ss/rating", { token: b.token, body: { value: 1 } });
  assert.deepEqual(r.data.rating, { score: 0, count: 2, myVote: 1 });
  // 不正値は400
  assert.equal((await call("POST", "/api/pages/level-147-ss/rating", { token: a.token, body: { value: 5 } })).status, 400);
  // 取消（value:0 と DELETE の両方）
  r = await call("POST", "/api/pages/level-147-ss/rating", { token: a.token, body: { value: 0 } });
  assert.deepEqual(r.data.rating, { score: 1, count: 1, myVote: 0 });
  r = await call("DELETE", "/api/pages/level-147-ss/rating", { token: b.token });
  assert.deepEqual(r.data.rating, { score: 0, count: 0, myVote: 0 });
  // 存在しないページは404
  assert.equal((await call("GET", "/api/pages/no-such-page/rating")).status, 404);
  // ページ詳細・一覧にも集計が含まれる
  await call("POST", "/api/pages/level-365-ss/rating", { token: a.token, body: { value: 1 } });
  const detail = await call("GET", "/api/pages/level-365-ss", { token: a.token });
  assert.deepEqual(detail.data.page.rating, { score: 1, count: 1, myVote: 1 });
  assert.equal(detail.data.page.ratingScore, 1);
  const list = await call("GET", "/api/pages?type=level&sort=ss");
  assert.equal(list.data.pages.find((p) => p.slug === "level-365-ss").ratingScore, 1);
  assert.equal(list.data.pages.find((p) => p.slug === "level-100-ss").ratingScore, 0);
});
