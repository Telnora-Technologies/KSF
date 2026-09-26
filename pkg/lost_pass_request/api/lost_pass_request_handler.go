package api

import (
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/lost_pass_request/model"
	"github.com/ksf-service/pkg/lost_pass_request/usecase"
	req "github.com/ksf-service/utils/http"
)

// CreateLostPassRequest handles creation of a lost pass request
func CreateLostPassRequest(w http.ResponseWriter, r *http.Request) {
	var body model.CreateLostPassRequestPayload
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	passRequest, err := usecase.CreateLostPassRequest(body, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, passRequest, "Lost pass request created successfully", http.StatusCreated)
}

// GetLostPassRequest retrieves a single lost pass request by ID
func GetLostPassRequest(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}

	passRequest, err := usecase.GetLostPassRequestByID(uint(id64), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, passRequest, "Lost pass request retrieved", http.StatusOK)
}

// ListLostPassRequests retrieves lost pass requests with optional filters and pagination
func ListLostPassRequests(w http.ResponseWriter, r *http.Request) {
	filters := map[string]string{
		"status":      req.GetRequestQueryItem(r, "status"),
		"pass_type":   req.GetRequestQueryItem(r, "pass_type"),
		"pass_number": req.GetRequestQueryItem(r, "pass_number"),
		"page":        req.GetRequestQueryItem(r, "page"),
		"limit":       req.GetRequestQueryItem(r, "limit"),
	}

	passRequests, total, err := usecase.GetLostPassRequestList(filters, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	meta := map[string]interface{}{}
	page, _ := strconv.Atoi(filters["page"])
	limit, _ := strconv.Atoi(filters["limit"])
	if limit == 0 {
		limit = 10
	}
	meta["total"] = total
	meta["page"] = page
	meta["limit"] = limit

	req.SendSuccessResponseWithMetadata(w, true, passRequests, "Lost pass requests retrieved", http.StatusOK, meta)
}

// ApproveLostPassRequest approves a lost pass request
func ApproveLostPassRequest(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}

	var body model.ApproveLostPassRequestPayload
	if err := req.GetRequestBody(r, &body); err != nil {
		// Approval notes are optional, so we continue even if body is empty
		body.ApprovalNotes = ""
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	passRequest, err := usecase.ApproveLostPassRequest(uint(id64), body, user)
	if err != nil {
		// Check if it's a "record not found" error
		if err.Error() == "record not found" {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
			return
		}
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, passRequest, "Lost pass request approved", http.StatusOK)
}

// RejectLostPassRequest rejects a lost pass request
func RejectLostPassRequest(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}

	var body model.RejectLostPassRequestPayload
	if err := req.GetRequestBody(r, &body); err != nil {
		// Rejection reason is optional, so we continue even if body is empty
		body.RejectionReason = ""
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	passRequest, err := usecase.RejectLostPassRequest(uint(id64), body, user)
	if err != nil {
		// Check if it's a "record not found" error
		if err.Error() == "record not found" {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
			return
		}
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, passRequest, "Lost pass request rejected", http.StatusOK)
}

// ResolveLostPassRequest marks a lost pass request as resolved
func ResolveLostPassRequest(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}

	var body model.ResolveLostPassRequestPayload
	if err := req.GetRequestBody(r, &body); err != nil {
		// Replacement issued defaults to false if not provided
		body.ReplacementIssued = false
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	passRequest, err := usecase.ResolveLostPassRequest(uint(id64), body, req.GetLoggedInUser(r))
	if err != nil {
		// Check if it's a "record not found" error
		if err.Error() == "record not found" {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
			return
		}
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, passRequest, "Lost pass request resolved", http.StatusOK)
}

// GetMyLostPassRequests retrieves lost pass requests created by the current user
func GetMyLostPassRequests(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)

	pageStr := req.GetRequestQueryItem(r, "page")
	limitStr := req.GetRequestQueryItem(r, "limit")

	page := 0
	limit := 10
	if p, err := strconv.Atoi(pageStr); err == nil && p >= 0 {
		page = p
	}
	if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
		limit = l
	}

	passRequests, total, err := usecase.GetLostPassRequestsByCreator(user.ID, limit, page)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	meta := map[string]interface{}{
		"total": total,
		"page":  page,
		"limit": limit,
	}

	req.SendSuccessResponseWithMetadata(w, true, passRequests, "Your lost pass requests retrieved", http.StatusOK, meta)
}
