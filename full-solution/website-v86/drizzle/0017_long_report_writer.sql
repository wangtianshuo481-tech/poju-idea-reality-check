-- Bounded long-report plans and generated revisions need the compatible writer.
DROP TRIGGER IF EXISTS island_temporary_run_history_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_long_report_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 18 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v18:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'long_report_writer_incompatible'); END;
