-- 2026-11-16: a shared reference library (日本升学资料: school identity records, official site entries, lab cards and
-- discovery sources). It is not anyone's own data: every signed-in account may read it, only an operator imports it.
-- Each record keeps every revision (rev): a student's task points at the revision it used, so a later batch never
-- rewrites what they worked from. state: active (current) · superseded (an older revision) · retired (no longer in the
-- latest complete batch). seen_batch: the batch that last confirmed the record (unchanged records too).
CREATE TABLE IF NOT EXISTS ref_items(
 kind TEXT NOT NULL,
 id TEXT NOT NULL,
 rev INTEGER NOT NULL,
 hash TEXT NOT NULL,
 state TEXT NOT NULL,
 batch_id TEXT NOT NULL,
 seen_batch TEXT NOT NULL,
 search TEXT NOT NULL DEFAULT '',
 facets TEXT NOT NULL DEFAULT '',
 data TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(kind,id,rev)
);
CREATE INDEX IF NOT EXISTS ref_items_kind_state ON ref_items(kind,state);
-- one import run: what was sent, by whom, and the report (added / modified / unchanged / restored / retired, and the
-- records that were skipped, failed a check or had no source)
CREATE TABLE IF NOT EXISTS ref_batches(
 id TEXT PRIMARY KEY,
 label TEXT NOT NULL,
 digest TEXT,
 operator TEXT NOT NULL,
 state TEXT NOT NULL,
 started_at TEXT NOT NULL,
 finished_at TEXT,
 report TEXT NOT NULL DEFAULT '{}'
);
