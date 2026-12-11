-- Only a completed, operator-confirmed import is copied into the live reference library.
CREATE TABLE IF NOT EXISTS ref_catalog_imports(
 id TEXT PRIMARY KEY NOT NULL,
 operator TEXT NOT NULL,
 manifest_sha TEXT NOT NULL,
 source_sha TEXT NOT NULL,
 manifest TEXT NOT NULL,
 state TEXT NOT NULL CHECK (state IN ('open','ready','published','canceled','rolled_back')),
 started_at TEXT NOT NULL,
 preview_hash TEXT,
 published_at TEXT,
 finished_at TEXT,
 last_op TEXT,
 added INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ref_catalog_single_open ON ref_catalog_imports ((1)) WHERE state IN ('open','ready');

CREATE TABLE IF NOT EXISTS ref_catalog_chunks(
 import_id TEXT NOT NULL,
 seq INTEGER NOT NULL,
 sha256 TEXT NOT NULL,
 n INTEGER NOT NULL,
 received_at TEXT NOT NULL,
 PRIMARY KEY (import_id,seq)
);

CREATE TABLE IF NOT EXISTS ref_catalog_stage(
 import_id TEXT NOT NULL,
 kind TEXT NOT NULL,
 id TEXT NOT NULL,
 rev INTEGER NOT NULL,
 hash TEXT NOT NULL,
 state TEXT NOT NULL,
 batch_id TEXT NOT NULL,
 seen_batch TEXT NOT NULL,
 search TEXT NOT NULL,
 facets TEXT NOT NULL,
 data TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY (import_id,kind,id,rev)
);
