-- Remove personal data (email and video contents) from orders.
-- Only order code, amount, opaque rate-limit hash, analytics tags and payment state stay.
CREATE TABLE orders_new (
  code TEXT PRIMARY KEY,
  amount INTEGER NOT NULL,
  rate_key TEXT NOT NULL,
  source TEXT NOT NULL,
  visitor TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'refunded')),
  channel TEXT,
  created_at INTEGER NOT NULL,
  checked_at INTEGER NOT NULL DEFAULT 0,
  paid_at INTEGER
);
INSERT INTO orders_new (code, amount, rate_key, source, visitor, status, channel, created_at, checked_at, paid_at)
SELECT code, amount, '', source, visitor, status, channel, created_at, checked_at, paid_at FROM orders;
DROP TABLE orders;
ALTER TABLE orders_new RENAME TO orders;
CREATE INDEX orders_rate ON orders (rate_key, status, created_at);
