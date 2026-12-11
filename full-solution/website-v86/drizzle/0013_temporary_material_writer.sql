-- Task-owned materials and message dependencies require a compatible writer.
DROP TRIGGER IF EXISTS island_task_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_task_material_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 14 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v14:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'task_material_writer_incompatible'); END;
