-- Review records share the scoped object store and require complete backup v6.
-- No user content is rewritten; no request-time DDL.
DROP TRIGGER IF EXISTS island_capability_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_capability_review_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 6 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v6:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'capability_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=6,writer_proof='studio-v6:' || last_op || ':' || revision || ':' || generation;
