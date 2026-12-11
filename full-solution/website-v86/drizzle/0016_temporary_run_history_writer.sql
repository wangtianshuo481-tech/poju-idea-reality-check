-- Preserve stopped request identity and late usage when a new direction starts.
DROP TRIGGER IF EXISTS island_temporary_artifact_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_temporary_run_history_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 17 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v17:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'temporary_run_history_writer_incompatible'); END;
