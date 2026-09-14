package api

import (
	"net/http"
	"strconv"

	acModel "github.com/ksf-service/pkg/access_control/model"
	"github.com/ksf-service/pkg/access_control/usecase"
	req "github.com/ksf-service/utils/http"
)

// CreateEntryBadge creates a new entry badge
func CreateEntryBadge(w http.ResponseWriter, r *http.Request) {
	var body acModel.EntryBadgeRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	issuer := req.GetLoggedInUser(r)
	badge, err := usecase.CreateEntryBadge(body, issuer)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, badge, "Entry badge created successfully", http.StatusCreated)
}

// GetAllEntryBadges retrieves all entry badges
func GetAllEntryBadges(w http.ResponseWriter, r *http.Request) {
	status := req.GetRequestQueryItem(r, "status") // Optional status filter
	badges, err := usecase.GetAllEntryBadges(status)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, badges, "Entry badges retrieved successfully", http.StatusOK)
}

// GetEntryBadgeByID retrieves a badge by ID
func GetEntryBadgeByID(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid badge id", http.StatusBadRequest)
		return
	}

	badge, err := usecase.GetEntryBadgeByID(uint(id64))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, badge, "Entry badge retrieved successfully", http.StatusOK)
}

// GetEntryBadgeByBadgeNumber retrieves a badge by badge number
func GetEntryBadgeByBadgeNumber(w http.ResponseWriter, r *http.Request) {
	badgeNumber, err := req.GetRequestParams(r, "badge_number")
	if err != nil || badgeNumber == "" {
		req.SendSuccessResponse(w, false, nil, "badge_number parameter is required", http.StatusBadRequest)
		return
	}

	badge, err := usecase.GetEntryBadgeByBadgeNumber(badgeNumber)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, badge, "Entry badge retrieved successfully", http.StatusOK)
}

// UpdateEntryBadge updates an existing entry badge
func UpdateEntryBadge(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid badge id", http.StatusBadRequest)
		return
	}

	var body acModel.EntryBadgeRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	updater := req.GetLoggedInUser(r)
	badge, err := usecase.UpdateEntryBadge(uint(id64), body, updater)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, badge, "Entry badge updated successfully", http.StatusOK)
}

// RevokeEntryBadge revokes an entry badge
func RevokeEntryBadge(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid badge id", http.StatusBadRequest)
		return
	}

	revoker := req.GetLoggedInUser(r)
	badge, err := usecase.RevokeEntryBadge(uint(id64), revoker)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, badge, "Entry badge revoked successfully", http.StatusOK)
}

// ActivateEntryBadge reactivates an entry badge
func ActivateEntryBadge(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid badge id", http.StatusBadRequest)
		return
	}

	activator := req.GetLoggedInUser(r)
	badge, err := usecase.ActivateEntryBadge(uint(id64), activator)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, badge, "Entry badge activated successfully", http.StatusOK)
}

// GetExpiredBadges returns all expired badges
func GetExpiredBadges(w http.ResponseWriter, r *http.Request) {
	badges, err := usecase.GetExpiredBadges()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, badges, "Expired badges retrieved successfully", http.StatusOK)
}

// ReportBadgeLost reports a badge as lost
func ReportBadgeLost(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid badge id", http.StatusBadRequest)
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
	activity, err := usecase.ReportBadgeLost(uint(id64), reporter, body.Notes)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activity, "Badge reported as lost successfully", http.StatusOK)
}

// ReprintBadge records a badge reprint
func ReprintBadge(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid badge id", http.StatusBadRequest)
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
	activity, err := usecase.ReprintBadge(uint(id64), reprinter, body.Notes)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activity, "Badge reprint recorded successfully", http.StatusOK)
}

// MarkBadgePrinted records that a badge was printed
func MarkBadgePrinted(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid badge id", http.StatusBadRequest)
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
	activity, err := usecase.MarkBadgePrinted(uint(id64), printer, body.Notes)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activity, "Badge printed status recorded successfully", http.StatusOK)
}

// GetRecentBadgeActivities retrieves recent badge activities
func GetRecentBadgeActivities(w http.ResponseWriter, r *http.Request) {
	limitStr := req.GetRequestQueryItem(r, "limit")
	activityType := req.GetRequestQueryItem(r, "activity_type")

	limit := 50 // default
	if limitStr != "" {
		if parsedLimit, err := strconv.Atoi(limitStr); err == nil {
			limit = parsedLimit
		}
	}

	activities, err := usecase.GetRecentBadgeActivities(limit, activityType)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activities, "Recent badge activities retrieved successfully", http.StatusOK)
}

// GetBadgeActivitiesByBadgeID retrieves all activities for a specific badge
func GetBadgeActivitiesByBadgeID(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid badge id", http.StatusBadRequest)
		return
	}

	activities, err := usecase.GetBadgeActivitiesByBadgeID(uint(id64))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activities, "Badge activities retrieved successfully", http.StatusOK)
}
