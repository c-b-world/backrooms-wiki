// seed-data.js から Worker 用の冪等シードSQL (worker/seed.sql) を生成する。
// 実行: node scripts/generate-seed.mjs
import { writeFileSync } from "node:fs";
import { SEED_PAGES } from "../seed-data.js";

const q = (v) => "'" + String(v).replace(/'/g, "''") + "'";
const ts = "2026-12-19T00:00:00.000Z";
let sql = `-- Backrooms Wiki シードデータ（冪等: 何度実行しても重複しない）
-- 既存3階層（Level 147-SS / 365-SS / 100-SS）＋実体・オブジェクト・探索ログ。
-- 使い方: wrangler d1 execute backrooms-wiki-db --remote --file=seed.sql
`;
for (const p of SEED_PAGES) {
  sql += `INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES (${q(p.slug)}, ${q(p.type)}, ${q(p.title)}, ${q(p.summary)}, ${q(p.body)}, ${q(JSON.stringify(p.structured))}, ${q(JSON.stringify(p.tags))}, ${q(JSON.stringify(p.categories))}, ${q(p.status)}, ${q(p.statusLabel || "")}, ${q(ts)}, ${q(ts)})
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', ${q(JSON.stringify({
    slug: p.slug, type: p.type, title: p.title, summary: p.summary, body: p.body,
    structured: p.structured, tags: p.tags, categories: p.categories,
    status: p.status, statusLabel: p.statusLabel || "",
  }))}, ${q(ts)} FROM pages WHERE slug = ${q(p.slug)}
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
`;
}
writeFileSync(new URL("../worker/seed.sql", import.meta.url), sql);
console.log("worker/seed.sql を生成しました:", SEED_PAGES.length, "ページ");
