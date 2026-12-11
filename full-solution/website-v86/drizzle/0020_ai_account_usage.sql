-- Account-wide accounting survives world imports. No monetary balance or
-- entitlement can be created by an imported usage statement.
CREATE TABLE island_ai_policy (
 owner TEXT PRIMARY KEY NOT NULL,
 version INTEGER NOT NULL DEFAULT 0,
 daily_requests INTEGER NOT NULL DEFAULT 50 CHECK(daily_requests BETWEEN 1 AND 50),
 max_waiting INTEGER NOT NULL DEFAULT 50 CHECK(max_waiting BETWEEN 1 AND 50),
 daily_output_limit INTEGER CHECK(daily_output_limit IS NULL OR daily_output_limit BETWEEN 1 AND 5000000),
 last_op TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE island_ai_calls (
 owner TEXT NOT NULL,
 id TEXT NOT NULL,
 generation INTEGER NOT NULL,
 operation_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 route TEXT NOT NULL,
 category TEXT NOT NULL,
 day TEXT NOT NULL,
 requested_model TEXT NOT NULL,
 reported_model TEXT,
 response_id TEXT,
 max_output INTEGER NOT NULL CHECK(max_output BETWEEN 1 AND 65536),
 state TEXT NOT NULL CHECK(state IN ('reserved','in_flight','settled','unknown','not_sent','blocked')),
 input_tokens INTEGER,
 output_tokens INTEGER,
 total_tokens INTEGER,
 cached_tokens INTEGER,
 reasoning_tokens INTEGER,
 policy_version INTEGER NOT NULL,
 version INTEGER NOT NULL DEFAULT 1,
 reason TEXT,
 completion_hash TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(owner,id)
);
--> statement-breakpoint
CREATE INDEX island_ai_calls_owner_day ON island_ai_calls(owner,day,created_at,id);
--> statement-breakpoint
CREATE INDEX island_ai_calls_owner_state ON island_ai_calls(owner,state,created_at,id);
--> statement-breakpoint
CREATE TABLE island_ai_claims (
 owner TEXT NOT NULL,
 generation INTEGER NOT NULL,
 operation_id TEXT NOT NULL,
 day TEXT NOT NULL,
 trial_id TEXT,
 released INTEGER NOT NULL DEFAULT 0,
 release_token TEXT,
 PRIMARY KEY(owner,generation,operation_id)
);
--> statement-breakpoint
CREATE TABLE island_ai_events (
 owner TEXT NOT NULL,
 id TEXT NOT NULL,
 call_id TEXT,
 kind TEXT NOT NULL,
 at TEXT NOT NULL,
 data TEXT NOT NULL,
 PRIMARY KEY(owner,id)
);
--> statement-breakpoint
CREATE TRIGGER island_ai_events_immutable_update BEFORE UPDATE ON island_ai_events BEGIN SELECT RAISE(ABORT,'ai_events_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER island_ai_events_immutable_delete BEFORE DELETE ON island_ai_events BEGIN SELECT RAISE(ABORT,'ai_events_immutable'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS island_guidance_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_ai_usage_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 21 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v21:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT,'ai_usage_writer_incompatible'); END;
