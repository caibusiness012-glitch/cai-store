-- Esegui una volta nel database Cloudflare D1 associato al Worker.
CREATE TABLE IF NOT EXISTS orders (
  stripe_session_id TEXT PRIMARY KEY,
  firebase_uid TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  order_number TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'eur',
  status TEXT NOT NULL DEFAULT 'Ricevuto',
  items_json TEXT NOT NULL DEFAULT '[]',
  shipping_name TEXT NOT NULL DEFAULT '',
  shipping_address TEXT NOT NULL DEFAULT '',
  tracking TEXT,
  carrier TEXT,
  recesso_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_firebase_uid_created ON orders(firebase_uid, created_at DESC);
