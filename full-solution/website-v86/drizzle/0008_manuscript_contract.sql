-- Explicitly retained manuscripts and revision references use island_objects.
-- Older writers do not preserve or validate the new v9 recovery contract.
DROP TRIGGER IF EXISTS island_document_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_manuscript_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 9 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v9:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'manuscript_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=9,writer_proof='studio-v9:' || last_op || ':' || revision || ':' || generation;
