-- [[module Rate]] 用のページ評価（1人1票、+1 / -1、変更・取消可）
CREATE TABLE IF NOT EXISTS page_ratings (
  page_id INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  value INTEGER NOT NULL CHECK (value IN (-1, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_page_ratings_page ON page_ratings(page_id);
