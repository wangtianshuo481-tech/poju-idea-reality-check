-- Task-owned editable artifacts require the compatible v16 writer.
DROP TRIGGER IF EXISTS island_manuscript_edit_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_temporary_artifact_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 16 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v16:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'temporary_artifact_writer_incompatible'); END;
