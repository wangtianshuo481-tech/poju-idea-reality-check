-- Rollback of 0024: removes only the index; no data changes.
DROP INDEX IF EXISTS u_records_last_op;
