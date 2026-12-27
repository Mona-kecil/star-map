-- One row per attempt to buy a video. The code opens the video once the order is paid.
CREATE TABLE orders (
  code TEXT PRIMARY KEY,       -- random; doubles as DOKU's invoice number
  amount INTEGER NOT NULL,     -- rupiah
  email TEXT NOT NULL,
  video TEXT NOT NULL,         -- JSON, a VideoRequest from src/lib/video.ts
  source TEXT NOT NULL,        -- the ad's label
  visitor TEXT NOT NULL,       -- PostHog's anonymous id, or ''
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'refunded')),
  channel TEXT,                -- how it was paid, such as QRIS_DOKU
  created_at INTEGER NOT NULL, -- unix seconds
  checked_at INTEGER NOT NULL DEFAULT 0, -- last time we asked DOKU
  paid_at INTEGER
);
CREATE INDEX orders_email ON orders (email, status, created_at);
