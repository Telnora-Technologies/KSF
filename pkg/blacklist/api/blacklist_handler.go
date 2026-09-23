package api

import (
	"net/http"
	"strconv"

	blModel "github.com/ksf-service/pkg/blacklist/model"
	"github.com/ksf-service/pkg/blacklist/usecase"
	req "github.com/ksf-service/utils/http"
)

func AddToBlacklist(w http.ResponseWriter, r *http.Request) {
	var body blModel.CreateBlacklistRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	entry, err := usecase.AddToBlacklist(body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, entry, "added to blacklist", http.StatusCreated)
}

func RemoveFromBlacklist(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid id", http.StatusBadRequest)
		return
	}
	if err := usecase.RemoveFromBlacklist(uint(id), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "removed from blacklist", http.StatusOK)
}

func IsBlacklisted(w http.ResponseWriter, r *http.Request) {
	var userIdPtr *uint
	var otherUserIdPtr *uint
	if v := req.GetRequestQueryItem(r, "user_id"); v != "" {
		if id64, err := strconv.ParseUint(v, 10, 32); err == nil {
			v := uint(id64)
			userIdPtr = &v
		}
	}
	if v := req.GetRequestQueryItem(r, "other_user_id"); v != "" {
		if id64, err := strconv.ParseUint(v, 10, 32); err == nil {
			v := uint(id64)
			otherUserIdPtr = &v
		}
	}
	ok, err := usecase.IsBlacklisted(userIdPtr, otherUserIdPtr)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	res := map[string]bool{"blacklisted": ok}
	req.SendSuccessResponse(w, true, res, "blacklist check", http.StatusOK)
}

func ListBlacklist(w http.ResponseWriter, r *http.Request) {
	entries, err := usecase.ListBlacklist(req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, entries, "blacklist entries", http.StatusOK)
}

func UpdateBlacklistEntry(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, _ := strconv.ParseUint(idStr, 10, 32)

	var body blModel.CreateBlacklistRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	// AddToBlacklist validates Name/Reason/BlacklistType on the same
	// request type; this edit path never did, so an update could blank a
	// blacklist entry's name or reason in a way create would have rejected.
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	entry, err := usecase.UpdateBlacklistEntry(uint(id), body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, entry, "updated blacklist", http.StatusOK)
}

func GetBlacklistIncidentHistory(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, _ := strconv.ParseUint(idStr, 10, 32)
	incidents, err := usecase.GetBlacklistIncidentHistory(uint(id), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "blacklist incident history", http.StatusOK)
}
