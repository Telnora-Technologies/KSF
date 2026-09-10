-- Migration 006: Complete shift management & attendance workflow
-- Adds scheduling detail fields, check-in/check-out tracking, and widens status enum

ALTER TABLE shifts ADD COLUMN name VARCHAR(191) DEFAULT NULL AFTER creator_id;
ALTER TABLE shifts ADD COLUMN unit VARCHAR(100) DEFAULT NULL AFTER name;
ALTER TABLE shifts ADD COLUMN duty_location VARCHAR(191) DEFAULT NULL AFTER unit;
ALTER TABLE shifts ADD COLUMN supervisor_id BIGINT UNSIGNED DEFAULT NULL AFTER duty_location;
ALTER TABLE shifts ADD COLUMN check_in_time DATETIME(3) DEFAULT NULL AFTER assigned_personnel_id;
ALTER TABLE shifts ADD COLUMN check_out_time DATETIME(3) DEFAULT NULL AFTER check_in_time;
ALTER TABLE shifts ADD COLUMN hours_worked DOUBLE DEFAULT 0 AFTER check_out_time;
ALTER TABLE shifts ADD COLUMN is_late_check_in TINYINT(1) DEFAULT 0 AFTER hours_worked;
ALTER TABLE shifts ADD COLUMN is_early_check_out TINYINT(1) DEFAULT 0 AFTER is_late_check_in;
ALTER TABLE shifts MODIFY COLUMN status ENUM('Upcoming','Active','Completed','Cancelled','MissedCheckIn') DEFAULT 'Upcoming';
