-- Rollback of drizzle/0023_unified_workspace.sql (2026-11-12). Removes only the unified workspace tables; no existing
-- table, row or trigger is touched. Run it only after exporting the unified data (账户设置 → 导出与删除), because it
-- deletes everything stored in these tables. Not applied automatically (prepare-data.mjs reads drizzle/ only).
DROP TABLE IF EXISTS u_audit;
DROP TABLE IF EXISTS u_deliveries;
DROP TABLE IF EXISTS u_events;
DROP TABLE IF EXISTS u_settings;
DROP TABLE IF EXISTS u_ledger;
DROP TABLE IF EXISTS u_job_attempts;
DROP TABLE IF EXISTS u_jobs;
DROP TABLE IF EXISTS u_ops;
DROP TABLE IF EXISTS u_blobs;
DROP TABLE IF EXISTS u_records;
