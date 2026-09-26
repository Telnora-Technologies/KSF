package api

import (
	"log"
	"net/http"
	"strconv"

	adminUsecase "github.com/ksf-service/pkg/admin/usecase"
	blModel "github.com/ksf-service/pkg/blacklist/model"
	"github.com/ksf-service/pkg/blacklist/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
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

// SearchBlacklistOtherUsers lets the blacklist add/edit screens type-ahead
// search existing outsider (OtherUsers) records by name/identity/contact, so
// a guard picks an existing person instead of typing a raw numeric id or
// duplicating a record that already exists. Scoped to blacklist's own
// Admin-or-Monitoring write gate (not the Admin-only /admin/other-user
// route) since M&E must be able to use this screen too.
func SearchBlacklistOtherUsers(w http.ResponseWriter, r *http.Request) {
	search := req.GetRequestQueryItem(r, "search")
	if search == "" {
		search = req.GetRequestQueryItem(r, "name")
	}
	tag := req.GetRequestQueryItem(r, "tag")
	limit, err := strconv.Atoi(req.GetRequestQueryItem(r, "limit"))
	if err != nil || limit <= 0 {
		limit = 20
	}
	page, err := strconv.Atoi(req.GetRequestQueryItem(r, "page"))
	if err != nil || page < 0 {
		page = 0
	}
	result, err := adminUsecase.GetAllOtherUsers(tag, search, page, limit)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, result, "other users retrieved successfully", http.StatusOK)
}

// CreateBlacklistOtherUser creates a brand-new outsider (OtherUsers) record
// from the blacklist add screen's "New person" path, so a guard blacklisting
// someone who has never been recorded before doesn't need a separate trip
// through the Admin-only /admin/other-user endpoint. Reuses the same
// validation and creation logic as that endpoint.
func CreateBlacklistOtherUser(w http.ResponseWriter, r *http.Request) {
	otherUser := userModel.OtherUsers{}
	if err := req.GetRequestBody(r, &otherUser); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	otherUser.ID = 0
	if err := otherUser.ValidateOtherUserCreate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	created, err := adminUsecase.CreateOtherUser(otherUser, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, created, "other user created successfully", http.StatusCreated)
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

// LinkIncidentToBlacklistEntry (C13b): links (or, with blacklist_entry_id 0,
// unlinks) a filed incident to the real person a blacklist entry is about.
func LinkIncidentToBlacklistEntry(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "incident_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	incidentId, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}

	var body struct {
		BlacklistEntryId uint `json:"blacklist_entry_id"`
	}
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	if err := usecase.LinkIncidentToBlacklistEntry(uint(incidentId), body.BlacklistEntryId, req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "incident link updated", http.StatusOK)
}
