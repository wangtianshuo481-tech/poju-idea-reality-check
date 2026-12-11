-- The additional task records share island_objects; protect them from older writers.
DROP TRIGGER IF EXISTS island_completion_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_task_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 13 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v13:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'task_writer_incompatible'); END;
