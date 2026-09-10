-- Migration 005: Add email, rank, status to users; self-service change password
-- Supports admin user management fields and account status per Koinonia Security Hub requirements

ALTER TABLE users ADD COLUMN email VARCHAR(191) UNIQUE DEFAULT NULL AFTER contact;
ALTER TABLE users ADD COLUMN `rank` VARCHAR(100) DEFAULT NULL AFTER email;
ALTER TABLE users ADD COLUMN status ENUM('active','inactive','suspended') DEFAULT 'active' AFTER `rank`;

-- No schema change needed for change-password (PATCH /api/v1/user/password) — it reuses
-- the existing users.password column.
