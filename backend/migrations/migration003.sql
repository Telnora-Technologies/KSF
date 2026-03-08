-- Migration 003: Add unique constraint on user_units.user_id
-- Ensures a user can only be a member of one unit at a time

-- Add unique index on user_units.user_id
ALTER TABLE user_units ADD UNIQUE INDEX idx_user_units_user_id (user_id);

-- Also add unique index on user_sub_units.user_id for consistency
ALTER TABLE user_sub_units ADD UNIQUE INDEX idx_user_sub_units_user_id (user_id);
