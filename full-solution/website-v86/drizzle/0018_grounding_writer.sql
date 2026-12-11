-- Exact quote pointers and epistemic declarations require their compatible writer.
DROP TRIGGER IF EXISTS island_long_report_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_grounding_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 19 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v19:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'grounding_writer_incompatible'); END;
