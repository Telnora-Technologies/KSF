package api

import (
	"github.com/ksf-service/pkg/system_settings/usecase"

	"github.com/gorilla/mux"
	"gorm.io/gorm"
)

type SystemSettingsHandler struct {
	useCase usecase.SystemSettingsUseCase
}

func NewSystemSettingsHandler(db *gorm.DB) *SystemSettingsHandler {
	useCase := usecase.NewSystemSettingsUseCase(db)
	return &SystemSettingsHandler{useCase: useCase}
}

// Router registers NO routes on purpose. System lockdown (a public status route
// and an Admin-only switch) was removed from APK 1: a safety app must never let
// one accidental tap stop field staff sending an SOS or filing a report. The
// settings table, model and use case are kept dormant so lockdown can return
// later as a safer "soft" version (sign-in and everyday use stopped, SOS and
// emergency alerts always allowed, with a confirmation and an audit line).
func Router(router *mux.Router, db *gorm.DB) {
	_ = NewSystemSettingsHandler(db)
}
