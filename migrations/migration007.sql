-- Migration 007: Multi-target broadcast support
-- Adds a broadcast_targets join table so a single broadcast can target multiple
-- units, specific users, and/or unit heads only, in addition to the legacy
-- unit_id (0 = everyone) field on broadcasts.

CREATE TABLE broadcast_targets (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  broadcast_id BIGINT UNSIGNED NOT NULL,
  unit_id BIGINT UNSIGNED DEFAULT NULL,
  user_id BIGINT UNSIGNED DEFAULT NULL,
  unit_heads_only TINYINT(1) DEFAULT 0,
  INDEX idx_broadcast_targets_broadcast_id (broadcast_id)
);
