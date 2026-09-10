-- Migration 010: Notifications module
-- New tables for in-app notifications and device push tokens.

CREATE TABLE notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at DATETIME(3) NULL,
  updated_at DATETIME(3) NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  type ENUM('new_report','new_assignment','shift_reminder','broadcast','operational_update','message') NOT NULL,
  title VARCHAR(191) NOT NULL,
  body TEXT,
  reference_type VARCHAR(50),
  reference_id BIGINT UNSIGNED DEFAULT NULL,
  is_read TINYINT(1) DEFAULT 0,
  INDEX idx_notifications_user_id (user_id),
  INDEX idx_notifications_is_read (is_read)
);

CREATE TABLE push_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at DATETIME(3) NULL,
  updated_at DATETIME(3) NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  token VARCHAR(255) NOT NULL UNIQUE,
  platform ENUM('ios','android') NOT NULL,
  INDEX idx_push_tokens_user_id (user_id)
);
