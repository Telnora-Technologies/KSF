package api

import (
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/operations/usecase"
	req "github.com/ksf-service/utils/http"
)

func purgeOperationID(w http.ResponseWriter, r *http.Request) (uint, bool) {
	item, err := req.GetRequestParams(r, "operation_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return 0, false
	}
	id, err := strconv.Atoi(item)
	if err != nil || id <= 0 {
		req.SendSuccessResponse(w, false, nil, "Invalid operation ID", http.StatusBadRequest)
		return 0, false
	}
	return uint(id), true
}

// PurgePreviewOperation answers "what would be deleted?" - counts only, nothing changes.
func PurgePreviewOperation(w http.ResponseWriter, r *http.Request) {
	id, ok := purgeOperationID(w, r)
	if !ok {
		return
	}
	sum, err := usecase.PurgePreview(id, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, sum, "This is what deleting the operation would remove", http.StatusOK)
}

// PurgeOperation permanently deletes the operation and everything recorded under it. The body
// (or ?confirm_name=) must carry the operation's exact name.
func PurgeOperation(w http.ResponseWriter, r *http.Request) {
	id, ok := purgeOperationID(w, r)
	if !ok {
		return
	}
	var body struct {
		ConfirmName string `json:"confirm_name"`
	}
	if r.Body != nil && r.ContentLength != 0 {
		req.GetRequestBody(r, &body)
	}
	if body.ConfirmName == "" {
		body.ConfirmName = r.URL.Query().Get("confirm_name")
	}
	sum, err := usecase.PurgeOperation(id, body.ConfirmName, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, sum, "The operation and everything under it was deleted", http.StatusOK)
}

// StartOperationNow starts a scheduled operation before its start time (Admin only).
func StartOperationNow(w http.ResponseWriter, r *http.Request) {
	id, ok := purgeOperationID(w, r)
	if !ok {
		return
	}
	operation, err := usecase.StartOperationNow(id, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operation, "Operation started successfully", http.StatusOK)
}