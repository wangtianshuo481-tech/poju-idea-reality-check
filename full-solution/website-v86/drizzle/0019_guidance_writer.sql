-- Temporal memory and shared-time revisions require their compatible writer.
DROP TRIGGER IF EXISTS island_grounding_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_guidance_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 20 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v20:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'guidance_writer_incompatible'); END;
