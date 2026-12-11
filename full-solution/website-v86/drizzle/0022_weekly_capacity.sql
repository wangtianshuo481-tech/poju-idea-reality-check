-- Weekly shared capacity, spent time, allocation status and owner-decided capacity
-- change records live in the existing time_plan object; they require writer23.
DROP TRIGGER IF EXISTS island_delivery_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_capacity_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 23 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v23:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT,'capacity_writer_incompatible'); END;
