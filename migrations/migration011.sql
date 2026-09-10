-- Migration 011: Unit-typed reports (Koinonia Security Hub requirements doc,
-- section 11 "Reports" and section 19 "Report Submission Requirements").
-- Adds the fields every report needs to be traceable and unit-tagged, without
-- forking the shared incident/report table into one table per unit.

ALTER TABLE incidents
  ADD COLUMN title VARCHAR(191) NOT NULL DEFAULT '',
  ADD COLUMN report_type ENUM('access_control','surveillance','crowd_control','qrf','traffic','me','gideon','unit_head') NULL,
  ADD COLUMN unit VARCHAR(191) NULL,
  ADD COLUMN reviewed_by_id BIGINT UNSIGNED NULL,
  ADD COLUMN remarks TEXT NULL,
  ADD CONSTRAINT fk_incidents_reviewed_by FOREIGN KEY (reviewed_by_id) REFERENCES users(id);
