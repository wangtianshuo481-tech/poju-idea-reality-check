-- The long reply contract remains in existing JSON records, but older writers
-- cannot safely validate or restore its longer beat. Reject them explicitly.
DROP TRIGGER IF EXISTS island_market_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_document_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 8 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v8:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'document_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=8,writer_proof='studio-v8:' || last_op || ':' || revision || ':' || generation;
