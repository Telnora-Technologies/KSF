package usecase

import (
	"github.com/ksf-service/pkg/system_settings/model"
	"github.com/ksf-service/pkg/system_settings/repository"
	"gorm.io/gorm"
)

type SystemSettingsUseCase interface {
	GetSettings() (*model.SystemSettings, error)
	SetLockdown(lockdown bool) (*model.SystemSettings, error)
}

type systemSettingsUseCase struct {
	repo repository.SystemSettingsRepository
}

func NewSystemSettingsUseCase(db *gorm.DB) SystemSettingsUseCase {
	repo := repository.NewSystemSettingsRepository(db)
	return &systemSettingsUseCase{repo: repo}
}

func (u *systemSettingsUseCase) GetSettings() (*model.SystemSettings, error) {
	return u.repo.GetSettings()
}

func (u *systemSettingsUseCase) SetLockdown(lockdown bool) (*model.SystemSettings, error) {
	return u.repo.UpdateLockdown(lockdown)
}
