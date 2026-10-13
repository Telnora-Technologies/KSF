package repository

// Database operations for the check settings and the morning-summary log.

import (
	"time"

	"github.com/ksf-service/pkg/findings/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// AllSettings returns every stored setting as key -> value.
func AllSettings(db *gorm.DB) (map[string]string, error) {
	var rows []model.FindingSetting
	if err := db.Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make(map[string]string, len(rows))
	for _, r := range rows {
		out[r.Key] = r.Value
	}
	return out, nil
}

// UpsertSetting stores one value (creating the row or replacing the value).
func UpsertSetting(db *gorm.DB, key, value string, byID uint, now time.Time) error {
	row := model.FindingSetting{Key: key, Value: value, UpdatedAt: now}
	if byID != 0 {
		row.UpdatedByID = &byID
	}
	return db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "key"}},
		DoUpdates: clause.AssignmentColumns([]string{"value", "updated_by_id", "updated_at"}),
	}).Create(&row).Error
}

// DeleteSettings removes the rows with these keys (back to the defaults).
func DeleteSettings(db *gorm.DB, keys []string) error {
	if len(keys) == 0 {
		return nil
	}
	return db.Where(clause.IN{Column: clause.Column{Name: "key"}, Values: toAny(keys)}).Delete(&model.FindingSetting{}).Error
}

func toAny(keys []string) []interface{} {
	out := make([]interface{}, len(keys))
	for i, k := range keys {
		out[i] = k
	}
	return out
}

// ClaimDigestDay inserts the day's row. true only for the caller that really inserted it: that caller (and no
// other) sends the morning summary.
func ClaimDigestDay(db *gorm.DB, day string, now time.Time) (bool, error) {
	row := model.FindingDigestLog{Day: day, CreatedAt: now}
	res := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
	if res.Error != nil {
		return false, res.Error
	}
	return res.RowsAffected > 0, nil
}

// ReleaseDigestDay takes the claim back (used only when nothing could be sent, so a later run may try again).
func ReleaseDigestDay(db *gorm.DB, day string) error {
	return db.Where("day = ?", day).Delete(&model.FindingDigestLog{}).Error
}

// DigestSent says whether the day's row exists.
func DigestSent(db *gorm.DB, day string) (bool, error) {
	var n int64
	if err := db.Model(&model.FindingDigestLog{}).Where("day = ?", day).Count(&n).Error; err != nil {
		return false, err
	}
	return n > 0, nil
}
