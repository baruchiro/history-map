-- Form submissions from the public site. fields is JSON the visitor typed (topic, message, optional contact).
-- No IP, user agent, cookie or other header is stored in this table. status defaults to 'new'.
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  fields TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
);

-- Hourly rate-limit counters. ip_hash is SHA-256 of a fixed prefix plus the client IP. The raw IP is not stored.
CREATE TABLE IF NOT EXISTS request_rates (
  ip_hash TEXT NOT NULL,
  hour TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, hour)
);
