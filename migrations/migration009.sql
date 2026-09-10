-- Migration 009: Link incidents (reports) to operations
-- Nullable — a report is not required to belong to an operation.

ALTER TABLE incidents ADD COLUMN operation_id BIGINT UNSIGNED DEFAULT NULL AFTER qrf_status;
ALTER TABLE incidents ADD INDEX idx_incidents_operation_id (operation_id);
