-- New topics and per-topic drafts remain in existing JSON object records.
-- Earlier writers cannot preserve the v10 topic and recovery contract.
DROP TRIGGER IF EXISTS island_manuscript_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_topic_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 10 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v10:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'topic_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=10,writer_proof='studio-v10:' || last_op || ':' || revision || ':' || generation;
