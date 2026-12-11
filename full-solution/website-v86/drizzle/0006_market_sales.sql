-- Stable account sales ledger. User import generations never mint or roll back rights.
CREATE TABLE island_market_records(kind TEXT NOT NULL,id TEXT NOT NULL,owner TEXT NOT NULL,version INTEGER NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),created_at TEXT NOT NULL,PRIMARY KEY(kind,id));
--> statement-breakpoint
CREATE INDEX island_market_owner ON island_market_records(owner,kind,created_at,id);
--> statement-breakpoint
CREATE TABLE island_market_operations(owner TEXT NOT NULL,id TEXT NOT NULL,request_hash TEXT NOT NULL,data TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(owner,id));
--> statement-breakpoint
DROP TRIGGER IF EXISTS island_capability_review_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_market_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 7 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v7:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'market_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=7,writer_proof='studio-v7:' || last_op || ':' || revision || ':' || generation;
