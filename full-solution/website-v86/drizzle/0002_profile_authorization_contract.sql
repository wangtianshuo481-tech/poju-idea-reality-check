-- Profile authorization contract v3. No user content is deleted or relabeled.
DROP TRIGGER IF EXISTS island_studio_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_profile_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 3 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v3:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'profile_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=3,writer_proof='studio-v3:' || last_op || ':' || revision || ':' || generation;
