-- Reading provenance, reply/context receipts and material deletion stay versioned.
CREATE TABLE island_material_deletions (owner TEXT NOT NULL, material_id TEXT NOT NULL, self_id TEXT NOT NULL, content_hash TEXT NOT NULL, deleted_at TEXT NOT NULL, operation_id TEXT NOT NULL, generation INTEGER NOT NULL, retained_material_ids TEXT NOT NULL DEFAULT '[]', PRIMARY KEY(owner,material_id));
--> statement-breakpoint
DROP TRIGGER IF EXISTS island_draft_preparation_writer_guard;
--> statement-breakpoint
CREATE TRIGGER island_completion_writer_guard BEFORE UPDATE ON island_owners
WHEN NEW.contract_version != 12 OR NEW.contract_version < OLD.contract_version OR NEW.writer_proof != 'studio-v12:' || NEW.last_op || ':' || NEW.revision || ':' || NEW.generation
BEGIN SELECT RAISE(ABORT, 'completion_writer_incompatible'); END;
--> statement-breakpoint
UPDATE island_owners SET contract_version=12,writer_proof='studio-v12:' || last_op || ':' || revision || ':' || generation;
