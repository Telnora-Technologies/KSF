-- Migration 012: Location history log.
-- Backs the GPS Tracking "History" screen — previously only the latest
-- location per user was stored (current_locations), with no way to replay
-- past movement.

CREATE TABLE location_histories (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at DATETIME(3) NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  longitude DOUBLE NULL,
  latitude DOUBLE NULL,
  address VARCHAR(191) NULL,
  INDEX idx_location_histories_user_id (user_id)
);
