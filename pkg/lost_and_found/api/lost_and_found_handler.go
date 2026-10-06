package api

import (
	"net/http"
	"strconv"

	lfModel "github.com/ksf-service/pkg/lost_and_found/model"
	"github.com/ksf-service/pkg/lost_and_found/usecase"
	req "github.com/ksf-service/utils/http"
)

// CreateLostFound handles creation of lost/found items
func CreateLostFound(w http.ResponseWriter, r *http.Request) {
	var body lfModel.LostFoundRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	item, err := usecase.CreateLostFound(body, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, item, "lost/found item created", http.StatusCreated)
}

// ListLostFound returns lost/found items with optional filters and pagination
func ListLostFound(w http.ResponseWriter, r *http.Request) {
	filters := map[string]string{
		"type":         req.GetRequestQueryItem(r, "type"),
		"address_name": req.GetRequestQueryItem(r, "address_name"),
		"page":         req.GetRequestQueryItem(r, "page"),
		"limit":        req.GetRequestQueryItem(r, "limit"),
	}
	items, total, returned, err := usecase.GetLostFoundList(filters)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	meta := map[string]interface{}{}
	// propagate pagination back
	page, _ := strconv.Atoi(filters["page"])
	limit, _ := strconv.Atoi(filters["limit"])
	if limit == 0 {
		limit = 10
	}
	meta["total"] = total
	meta["returned"] = returned
	meta["pending"] = total - returned
	meta["page"] = page
	meta["limit"] = limit
	req.SendSuccessResponseWithMetadata(w, true, items, "lost/found items retrieved", http.StatusOK, meta)
}

// GetLostFound retrieves a single record by id
func GetLostFound(w http.ResponseWriter, r *http.Request) {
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
	item, err := usecase.GetLostFoundByID(uint(id64))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}
	req.SendSuccessResponse(w, true, item, "lost/found item retrieved", http.StatusOK)
}

// ClaimLostFound marks an item as claimed with name and phone
func ClaimLostFound(w http.ResponseWriter, r *http.Request) {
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
	var body lfModel.ClaimRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	item, err := usecase.ClaimLostFound(uint(id64), body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, item, "item claimed", http.StatusOK)
}
