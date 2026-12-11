-- Complete remaining creator/task contracts and signed TEST payment inbox.
CREATE TABLE island_payment_events (
 id TEXT PRIMARY KEY NOT NULL,
 payload_hash TEXT NOT NULL,
 event_type TEXT NOT NULL,
 order_id TEXT,
 state TEXT NOT NULL CHECK(state IN ('received','processing','applied','ignored')),
 process_token TEXT,
 attempts INTEGER NOT NULL DEFAULT 0,
 received_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 error_code TEXT
);
--> statement-breakpoint
CREATE TRIGGER island_payment_identity_immutable BEFORE UPDATE ON island_payment_events WHEN NEW.id!=OLD.id OR NEW.payload_hash!=OLD.payload_hash OR NEW.event_type!=OLD.event_type OR NEW.received_at!=OLD.received_at BEGIN SELECT RAISE(ABORT,'payment_event_identity_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER island_payment_event_no_delete BEFORE DELETE ON island_payment_events BEGIN SELECT RAISE(ABORT,'payment_event_identity_immutable'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS island_ai_usage_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_delivery_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 22 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v22:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT,'delivery_writer_incompatible'); END;
