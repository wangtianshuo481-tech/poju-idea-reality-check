-- Self lifecycle contract v4. Preserve user content and earlier migration files.
DROP TRIGGER IF EXISTS island_profile_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_lifecycle_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 4 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v4:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'lifecycle_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=4,writer_proof='studio-v4:' || last_op || ':' || revision || ':' || generation;
