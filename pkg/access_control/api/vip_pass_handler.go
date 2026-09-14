package api

import (
	"net/http"
	"strconv"

	acModel "github.com/ksf-service/pkg/access_control/model"
	"github.com/ksf-service/pkg/access_control/usecase"
	req "github.com/ksf-service/utils/http"
)

// CreateVIPPass creates a new VIP pass
func CreateVIPPass(w http.ResponseWriter, r *http.Request) {
	var body acModel.VIPPassRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	issuer := req.GetLoggedInUser(r)
	vipPass, err := usecase.CreateVIPPass(body, issuer)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vipPass, "VIP pass created successfully", http.StatusCreated)
}

// GetAllVIPPasses retrieves all VIP passes
func GetAllVIPPasses(w http.ResponseWriter, r *http.Request) {
	status := req.GetRequestQueryItem(r, "status") // Optional status filter
	passes, err := usecase.GetAllVIPPasses(status)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, passes, "VIP passes retrieved successfully", http.StatusOK)
}

// GetVIPPassByID retrieves a VIP pass by ID
func GetVIPPassByID(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP pass id", http.StatusBadRequest)
		return
	}

	vipPass, err := usecase.GetVIPPassByID(uint(id64))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vipPass, "VIP pass retrieved successfully", http.StatusOK)
}

// GetVIPPassByPassNumber retrieves a VIP pass by pass number
func GetVIPPassByPassNumber(w http.ResponseWriter, r *http.Request) {
	passNumber, err := req.GetRequestParams(r, "pass_number")
	if err != nil || passNumber == "" {
		req.SendSuccessResponse(w, false, nil, "pass_number parameter is required", http.StatusBadRequest)
		return
	}

	vipPass, err := usecase.GetVIPPassByPassNumber(passNumber)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vipPass, "VIP pass retrieved successfully", http.StatusOK)
}

// UpdateVIPPass updates an existing VIP pass
func UpdateVIPPass(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP pass id", http.StatusBadRequest)
		return
	}

	var body acModel.VIPPassRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	updater := req.GetLoggedInUser(r)
	vipPass, err := usecase.UpdateVIPPass(uint(id64), body, updater)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vipPass, "VIP pass updated successfully", http.StatusOK)
}

// RevokeVIPPass revokes a VIP pass
func RevokeVIPPass(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP pass id", http.StatusBadRequest)
		return
	}

	revoker := req.GetLoggedInUser(r)
	vipPass, err := usecase.RevokeVIPPass(uint(id64), revoker)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vipPass, "VIP pass revoked successfully", http.StatusOK)
}

// ActivateVIPPass reactivates a VIP pass
func ActivateVIPPass(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP pass id", http.StatusBadRequest)
		return
	}

	activator := req.GetLoggedInUser(r)
	vipPass, err := usecase.ActivateVIPPass(uint(id64), activator)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vipPass, "VIP pass activated successfully", http.StatusOK)
}

// SuspendVIPPass suspends a VIP pass
func SuspendVIPPass(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP pass id", http.StatusBadRequest)
		return
	}

	var body struct {
		Reason string `json:"reason,omitempty"`
	}
	if err := req.GetRequestBody(r, &body); err != nil {
		// Reason is optional, so we continue even if body is empty
		body.Reason = ""
	}

	suspender := req.GetLoggedInUser(r)
	vipPass, err := usecase.SuspendVIPPass(uint(id64), suspender, body.Reason)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vipPass, "VIP pass suspended successfully", http.StatusOK)
}

// GetExpiredVIPPasses returns all expired VIP passes
func GetExpiredVIPPasses(w http.ResponseWriter, r *http.Request) {
	passes, err := usecase.GetExpiredVIPPasses()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, passes, "Expired VIP passes retrieved successfully", http.StatusOK)
}

// GetVIPPassesByAccessLevel retrieves all active VIP passes
func GetVIPPassesByAccessLevel(w http.ResponseWriter, r *http.Request) {
	passes, err := usecase.GetVIPPassesByAccessLevel()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, passes, "VIP passes retrieved successfully", http.StatusOK)
}

// ReportVIPPassLost reports a VIP pass as lost
func ReportVIPPassLost(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP pass id", http.StatusBadRequest)
		return
	}

	var body struct {
		Notes string `json:"notes,omitempty"`
	}
	if err := req.GetRequestBody(r, &body); err != nil {
		// Notes are optional, so we continue even if body is empty
		body.Notes = ""
	}

	reporter := req.GetLoggedInUser(r)
	activity, err := usecase.ReportVIPPassLost(uint(id64), reporter, body.Notes)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activity, "VIP pass reported as lost successfully", http.StatusOK)
}

// ReprintVIPPass records a VIP pass reprint
func ReprintVIPPass(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP pass id", http.StatusBadRequest)
		return
	}

	var body struct {
		Notes string `json:"notes,omitempty"`
	}
	if err := req.GetRequestBody(r, &body); err != nil {
		// Notes are optional, so we continue even if body is empty
		body.Notes = ""
	}

	reprinter := req.GetLoggedInUser(r)
	activity, err := usecase.ReprintVIPPass(uint(id64), reprinter, body.Notes)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activity, "VIP pass reprint recorded successfully", http.StatusOK)
}

// MarkVIPPassPrinted records that a VIP pass was printed
func MarkVIPPassPrinted(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid VIP pass id", http.StatusBadRequest)
		return
	}

	var body struct {
		Notes string `json:"notes,omitempty"`
	}
	if err := req.GetRequestBody(r, &body); err != nil {
		// Notes are optional, so we continue even if body is empty
		body.Notes = ""
	}

	printer := req.GetLoggedInUser(r)
	activity, err := usecase.MarkVIPPassPrinted(uint(id64), printer, body.Notes)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activity, "VIP pass printed status recorded successfully", http.StatusOK)
}
