-- Migration 002: Create Parking Management Tables
-- Manages parking records for Traffic and Access zones

-- Create parking_records table
CREATE TABLE IF NOT EXISTS parking_records (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    main_zone VARCHAR(20) NOT NULL COMMENT 'TRAFFIC or ACCESS',
    sub_zone VARCHAR(50) NOT NULL COMMENT 'A, B, C, OVERFLOW, DROP_OFF for Traffic; VIP, STAFF, MEDIA, etc. for Access',
    time_in TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    time_out TIMESTAMP NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ARRIVED' COMMENT 'ARRIVED, PARKED, EXITED',
    plate_number VARCHAR(20) NULL,
    category VARCHAR(50) NULL COMMENT 'VIP, STAFF, VISITOR, PERFORMER, ARTIST, MEDIA, SPECIAL_GUEST',
    handled_by VARCHAR(255) NOT NULL COMMENT 'Officer ID or name',
    notes LONGTEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,
    
    INDEX idx_main_zone (main_zone),
    INDEX idx_sub_zone (sub_zone),
    INDEX idx_time_in (time_in),
    INDEX idx_status (status),
    INDEX idx_plate_number (plate_number),
    INDEX idx_handled_by (handled_by),
    INDEX idx_created_at (created_at),
    INDEX idx_deleted_at (deleted_at),
    INDEX idx_main_sub_zone (main_zone, sub_zone),
    INDEX idx_zone_status (main_zone, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
COMMENT='Stores all parking records for both Traffic and Access zones';

-- Create traffic_parking table for traffic zone specific records
CREATE TABLE IF NOT EXISTS traffic_parking (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    officer_id VARCHAR(255) NOT NULL,
    officer_name VARCHAR(255) NOT NULL,
    record_id BIGINT UNSIGNED NOT NULL,
    sub_zone VARCHAR(50) NOT NULL COMMENT 'A, B, C, OVERFLOW, DROP_OFF',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,
    
    FOREIGN KEY (record_id) REFERENCES parking_records(id) ON DELETE CASCADE,
    INDEX idx_officer_id (officer_id),
    INDEX idx_sub_zone (sub_zone),
    INDEX idx_record_id (record_id),
    INDEX idx_created_at (created_at),
    INDEX idx_deleted_at (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
COMMENT='Tracks traffic zone parking operations';

-- Create access_parking table for access zone specific records
CREATE TABLE IF NOT EXISTS access_parking (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    officer_id VARCHAR(255) NOT NULL,
    officer_name VARCHAR(255) NOT NULL,
    record_id BIGINT UNSIGNED NOT NULL,
    sub_zone VARCHAR(50) NOT NULL COMMENT 'VIP, STAFF, MEDIA, SPECIAL_GUEST, PERFORMER, ARTIST',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,
    
    FOREIGN KEY (record_id) REFERENCES parking_records(id) ON DELETE CASCADE,
    INDEX idx_officer_id (officer_id),
    INDEX idx_sub_zone (sub_zone),
    INDEX idx_record_id (record_id),
    INDEX idx_created_at (created_at),
    INDEX idx_deleted_at (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
COMMENT='Tracks access zone parking operations';
