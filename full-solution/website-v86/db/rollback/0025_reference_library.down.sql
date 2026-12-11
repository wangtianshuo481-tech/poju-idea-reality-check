-- Rollback of 0025: removes the shared reference library (日本升学资料) and its import batches. A student's own task
-- keeps the snapshot material it was started from (u_records / u_blobs), so their work stays readable.
DROP INDEX IF EXISTS ref_items_kind_state;
DROP TABLE IF EXISTS ref_items;
DROP TABLE IF EXISTS ref_batches;
