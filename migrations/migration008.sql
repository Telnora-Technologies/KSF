-- Migration 008: Enforce operation status enum (adds 'archived')

ALTER TABLE operations MODIFY COLUMN status ENUM('active','completed','archived','cancelled') DEFAULT 'active';
