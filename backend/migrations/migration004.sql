-- Migration 004: Add QRF-specific fields to incidents table
-- Supports QRF workflow: Accept, EnRoute, OnScene, Close

-- Add QRF workflow timestamp fields
ALTER TABLE incidents ADD COLUMN time_accepted DATETIME(3) DEFAULT NULL AFTER time_resolved;
ALTER TABLE incidents ADD COLUMN time_en_route DATETIME(3) DEFAULT NULL AFTER time_accepted;
ALTER TABLE incidents ADD COLUMN time_on_scene DATETIME(3) DEFAULT NULL AFTER time_en_route;

-- Add resolution type field
ALTER TABLE incidents ADD COLUMN resolution_type VARCHAR(50) DEFAULT NULL AFTER time_on_scene;

-- Add assigned by field (user who assigned the incident)
ALTER TABLE incidents ADD COLUMN assigned_by BIGINT UNSIGNED DEFAULT NULL AFTER assigned_to;

-- Add notes field for incident notes
ALTER TABLE incidents ADD COLUMN notes TEXT DEFAULT NULL AFTER outcome;

-- Add QRF status field for tracking incident workflow state
ALTER TABLE incidents ADD COLUMN qrf_status ENUM('Pending', 'Accepted', 'EnRoute', 'OnScene', 'Completed') DEFAULT 'Pending' AFTER notes;

-- Add index for QRF status queries
ALTER TABLE incidents ADD INDEX idx_incidents_qrf_status (qrf_status);
ALTER TABLE incidents ADD INDEX idx_incidents_assigned_to_status (assigned_to, status);
