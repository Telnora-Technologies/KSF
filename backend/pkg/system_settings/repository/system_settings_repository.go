package repository

import (
	"github.com/ksf-service/pkg/system_settings/model"
	"gorm.io/gorm"
)

type SystemSettingsRepository interface {
	GetSettings() (*model.SystemSettings, error)
	UpdateLockdown(lockdown bool) (*model.SystemSettings, error)
}

type systemSettingsRepository struct {
	db *gorm.DB
}

func NewSystemSettingsRepository(db *gorm.DB) SystemSettingsRepository {
	return &systemSettingsRepository{db: db}
}

func (r *systemSettingsRepository) GetSettings() (*model.SystemSettings, error) {
	var settings model.SystemSettings
	err := r.db.FirstOrCreate(&settings).Error
	if err != nil {
		return nil, err
	}
	return &settings, nil
}

func (r *systemSettingsRepository) UpdateLockdown(lockdown bool) (*model.SystemSettings, error) {
	var settings model.SystemSettings
	err := r.db.FirstOrCreate(&settings).Error
	if err != nil {
		return nil, err
	}

	settings.Lockdown = lockdown
	err = r.db.Save(&settings).Error
	if err != nil {
		return nil, err
	}
	return &settings, nil
}
