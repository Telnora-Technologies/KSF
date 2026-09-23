package api

import (
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/special_roles/model"
	"github.com/ksf-service/pkg/special_roles/usecase"
	req "github.com/ksf-service/utils/http"
)

func CreateSpecialRoleAssignment(w http.ResponseWriter, r *http.Request) {
	var body model.CreateSpecialRoleAssignmentRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	assignment, err := usecase.CreateSpecialRoleAssignment(body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, assignment, "special role assignment created", http.StatusCreated)
}

func ListSpecialRoleAssignments(w http.ResponseWriter, r *http.Request) {
	var operationId uint
	if opStr := req.GetRequestQueryItem(r, "operation_id"); opStr != "" {
		id, _ := strconv.ParseUint(opStr, 10, 32)
		operationId = uint(id)
	}

	assignments, err := usecase.ListSpecialRoleAssignments(operationId, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, assignments, "special role assignments listed", http.StatusOK)
}

func DeleteSpecialRoleAssignment(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, _ := strconv.ParseUint(idStr, 10, 32)

	if err := usecase.DeleteSpecialRoleAssignment(uint(id), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "special role assignment removed", http.StatusOK)
}

// SetSpecialRoleAssignmentLead designates a roster entry as the team lead for
// its role on its operation, replacing whoever previously held that lead for
// the same (operation, role) pair.
func SetSpecialRoleAssignmentLead(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, _ := strconv.ParseUint(idStr, 10, 32)

	assignment, err := usecase.SetRosterLead(uint(id), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, assignment, "team lead set", http.StatusOK)
}

// UnsetSpecialRoleAssignmentLead clears the lead marker from a roster entry
// without designating a replacement.
func UnsetSpecialRoleAssignmentLead(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, _ := strconv.ParseUint(idStr, 10, 32)

	if err := usecase.UnsetRosterLead(uint(id), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "team lead cleared", http.StatusOK)
}
