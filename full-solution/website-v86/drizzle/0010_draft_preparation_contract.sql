-- Prepared drafts and exact consumption references remain in existing JSON records.
-- Earlier writers cannot preserve the v11 preparation and recovery contract.
DROP TRIGGER IF EXISTS island_topic_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_draft_preparation_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 11 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v11:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'draft_preparation_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=11,writer_proof='studio-v11:' || last_op || ':' || revision || ':' || generation;
