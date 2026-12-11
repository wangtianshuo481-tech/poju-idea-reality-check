-- Additive content in the existing owner/generation object store; no new tables.
DROP TRIGGER IF EXISTS island_lifecycle_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_capability_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 5 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v5:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'capability_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=5,writer_proof='studio-v5:' || last_op || ':' || revision || ':' || generation;
