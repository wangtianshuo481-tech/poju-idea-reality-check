-- Unified workspace (2026-11-12): 探索方向 / 行动指导 / 方法工作室 share one account, one records table with
-- per-record versions, idempotency keys, a persistent job queue with leases, a money ledger, progress events, reminders'
-- delivery keys and an audit trail. Every row carries owner; every query in lib/server/unified filters by it. SQLite has
-- no row-level security, so the owner filter in the shared query helpers is the second line after the access gate.
-- New tables only: nothing existing is altered, and island_owners' revision is not involved, so background work does
-- not conflict with the person's own edits elsewhere.
CREATE TABLE IF NOT EXISTS u_records (
 owner TEXT NOT NULL,
 kind TEXT NOT NULL,
 id TEXT NOT NULL,
 parent_id TEXT NOT NULL DEFAULT '',
 case_id TEXT NOT NULL DEFAULT '',
 version INTEGER NOT NULL DEFAULT 1,
 state TEXT NOT NULL DEFAULT '',
 demo INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 deleted_at TEXT,
 last_op TEXT NOT NULL DEFAULT '',
 data TEXT NOT NULL,
 PRIMARY KEY (owner, kind, id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS u_records_parent ON u_records(owner, kind, parent_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS u_records_case ON u_records(owner, case_id, kind);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_blobs (
 owner TEXT NOT NULL,
 material_id TEXT NOT NULL,
 part INTEGER NOT NULL,
 data BLOB NOT NULL,
 PRIMARY KEY (owner, material_id, part)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_ops (
 owner TEXT NOT NULL,
 scope TEXT NOT NULL,
 key TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 status INTEGER NOT NULL,
 response TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY (owner, scope, key)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_jobs (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL,
 kind TEXT NOT NULL,
 target_id TEXT NOT NULL,
 state TEXT NOT NULL,
 run_after TEXT NOT NULL,
 lease_token TEXT,
 lease_expires_at TEXT,
 heartbeat_at TEXT,
 attempts INTEGER NOT NULL DEFAULT 0,
 cancel_requested INTEGER NOT NULL DEFAULT 0,
 slices INTEGER NOT NULL DEFAULT 0,
 max_attempts INTEGER NOT NULL DEFAULT 3,
 idempotency_key TEXT NOT NULL,
 checkpoint TEXT NOT NULL DEFAULT '{}',
 error_class TEXT,
 error_message TEXT,
 lang TEXT NOT NULL DEFAULT 'zh',
 demo INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE (owner, idempotency_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS u_jobs_due ON u_jobs(state, run_after);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_job_attempts (
 id TEXT PRIMARY KEY,
 job_id TEXT NOT NULL,
 owner TEXT NOT NULL,
 worker_id TEXT NOT NULL,
 slice INTEGER NOT NULL,
 started_at TEXT NOT NULL,
 ended_at TEXT,
 outcome TEXT,
 error_class TEXT,
 receipt TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS u_job_attempts_job ON u_job_attempts(owner, job_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_ledger (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL,
 run_id TEXT NOT NULL,
 job_id TEXT NOT NULL,
 call_key TEXT NOT NULL,
 provider TEXT NOT NULL,
 model TEXT NOT NULL,
 state TEXT NOT NULL,
 reserved INTEGER NOT NULL,
 settled INTEGER,
 currency TEXT NOT NULL,
 input_tokens INTEGER,
 cached_tokens INTEGER,
 output_tokens INTEGER,
 searches INTEGER NOT NULL DEFAULT 0,
 price_version INTEGER NOT NULL,
 month TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE (owner, call_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS u_ledger_run ON u_ledger(owner, run_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS u_ledger_month ON u_ledger(owner, month);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_settings (
 owner TEXT NOT NULL,
 name TEXT NOT NULL,
 version INTEGER NOT NULL,
 data TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY (owner, name)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_events (
 owner TEXT NOT NULL,
 stream TEXT NOT NULL,
 seq INTEGER NOT NULL,
 at TEXT NOT NULL,
 type TEXT NOT NULL,
 data TEXT NOT NULL,
 PRIMARY KEY (owner, stream, seq)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_deliveries (
 owner TEXT NOT NULL,
 reminder_id TEXT NOT NULL,
 fire_at TEXT NOT NULL,
 state TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY (owner, reminder_id, fire_at)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS u_audit (
 owner TEXT NOT NULL,
 id TEXT NOT NULL,
 at TEXT NOT NULL,
 actor TEXT NOT NULL,
 action TEXT NOT NULL,
 object_kind TEXT NOT NULL,
 object_id TEXT NOT NULL,
 meta TEXT NOT NULL,
 PRIMARY KEY (owner, id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS u_audit_object ON u_audit(owner, object_kind, object_id);
