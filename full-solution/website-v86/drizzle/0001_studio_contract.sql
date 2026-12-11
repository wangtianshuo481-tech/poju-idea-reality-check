ALTER TABLE island_owners ADD COLUMN contract_version integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE island_owners ADD COLUMN writer_proof text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TRIGGER island_studio_writer_guard BEFORE UPDATE ON island_owners
WHEN OLD.contract_version >= 2 AND (NEW.contract_version < 2 OR NEW.writer_proof != 'studio-v2:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation)
BEGIN SELECT RAISE(ABORT, 'studio_writer_incompatible'); END;
