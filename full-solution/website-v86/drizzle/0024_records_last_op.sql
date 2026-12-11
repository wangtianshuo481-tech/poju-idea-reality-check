-- 2026-11-15: commit() checks a write with one count over the records that carry its operation id (D1 allows at most
-- 100 bound parameters per statement, and the per-record check went past it). This index keeps that count from scanning
-- every record of the owner inside the write.
CREATE INDEX IF NOT EXISTS u_records_last_op ON u_records(owner, last_op);
