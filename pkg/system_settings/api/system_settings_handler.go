package api

import (
	"encoding/json"
	"net/http"

	"github.com/ksf-service/pkg/system_settings/usecase"
	req "github.com/ksf-service/utils/http"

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

func (h *SystemSettingsHandler) GetLockdownStatus(w http.ResponseWriter, r *http.Request) {
	settings, err := h.useCase.GetSettings()
	if err != nil {
		req.SendErrorResponse(w, "Failed to get settings", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, settings, "Success", http.StatusOK)
}

func (h *SystemSettingsHandler) SetLockdown(w http.ResponseWriter, r *http.Request) {
	var lockdownReq struct {
		Lockdown bool `json:"lockdown"`
	}

	if err := json.NewDecoder(r.Body).Decode(&lockdownReq); err != nil {
		req.SendErrorResponse(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	settings, err := h.useCase.SetLockdown(lockdownReq.Lockdown)
	if err != nil {
		req.SendErrorResponse(w, "Failed to update lockdown", http.StatusInternalServerError)
		return
	}

	message := "System unlocked"
	if lockdownReq.Lockdown {
		message = "System locked down"
	}

	req.SendSuccessResponse(w, true, settings, message, http.StatusOK)
}

func Router(router *mux.Router, db *gorm.DB) {
	handler := NewSystemSettingsHandler(db)

	// Deliberately unauthenticated: the login screen needs to know whether
	// the system is locked down before the user has a token, to block login
	// attempts up front for non-elevated roles. Only leaks a boolean plus
	// timestamps (see SystemSettings) — no PII.
	baseRoute := router.PathPrefix("/api/v1/system").Subrouter()
	baseRoute.HandleFunc("/lockdown", handler.GetLockdownStatus).Methods("GET")

	// Protected route: system-wide lockdown is inherently system-wide, so
	// unlike other AuthMiddlewareAdminOrGideonOrUnitHead-gated routes there's
	// no per-unit scope to restrict a Unit Head to — this previously used
	// that middleware anyway, letting a Unit Head of even a minor unit lock
	// down the entire system for everyone.
	adminRoute := router.PathPrefix("/api/v1/system").Subrouter()
	adminRoute.Use(req.AuthMiddlewareAdminOrGideon)
	adminRoute.HandleFunc("/lockdown", handler.SetLockdown).Methods("POST")
}
