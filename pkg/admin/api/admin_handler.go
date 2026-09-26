package api

import (
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/admin/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	req "github.com/ksf-service/utils/http"
)

// AdminHandler handles HTTP requests

func AdminGetUser(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(item, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid user_id", http.StatusBadRequest)
		return
	}
	user, err := usecase.GetUser(uint(id), req.GetLoggedInUser(r))
	if err != nil {
		// Only a genuine authorization failure is a 403 — a malformed ID is
		// handled above, and anything else (e.g. the user doesn't exist) is
		// a plain lookup failure, not "forbidden".
		status := http.StatusBadRequest
		if errors.Is(err, userUsecase.ErrForbidden) {
			status = http.StatusForbidden
		}
		req.SendSuccessResponse(w, false, nil, err.Error(), status)
		return
	}
	req.SendSuccessResponse(w, true, user, "User retrieved successfully", http.StatusOK)
}

func AdminGetAllUsers(w http.ResponseWriter, r *http.Request) {
	users, err := usecase.GetAllUsers(req.GetLoggedInUser(r))
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, users, "Users retrieved successfully", http.StatusOK)
}

// AdminGetAllUsersForExport backs the Admin-wide Export Personnel screen. It
// returns exactly what AdminGetAllUsers returns (same usecase, same scoping,
// same fields) but additionally records an audit line, mirroring incident's
// GetAllIncidentsForExport. This export has no filters of its own (the phone
// screen filters client-side over the full list), so the audit line only
// ever records actor + row count.
func AdminGetAllUsersForExport(w http.ResponseWriter, r *http.Request) {
	actor := req.GetLoggedInUser(r)
	users, err := usecase.GetAllUsers(actor)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	userrepo.UpdateAuditLogAbout(actor, 0, "personnel_export", personnelExportAuditText(actor, len(users)))
	req.SendSuccessResponse(w, true, users, "Users retrieved successfully", http.StatusOK)
}

// personnelExportAuditText is the audit sentence for a personnel export.
func personnelExportAuditText(actor userModel.Users, count int) string {
	return fmt.Sprintf("%s exported %d personnel record(s)", actor.AuditName(), count)
}

// AdminSearchUsers is the paginated counterpart to AdminGetAllUsers — see
// usecase.SearchUsers for why this is a separate endpoint rather than adding
// params to the existing one.
func AdminSearchUsers(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	search := r.URL.Query().Get("search")

	users, total, err := usecase.SearchUsers(req.GetLoggedInUser(r), page, limit, search)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"users": users, "total": total}, "Users retrieved successfully", http.StatusOK)
}

func AdminCreateOtherUser(w http.ResponseWriter, r *http.Request) {
	otherUser := userModel.OtherUsers{}
	req.GetRequestBody(r, &otherUser)
	otherUser.ID = 0 // a new record, never an overwrite of an existing one
	err := otherUser.ValidateOtherUserCreate()
	user := req.GetLoggedInUser(r)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	otherUser, err = usecase.CreateOtherUser(otherUser, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, otherUser, "Other user created successfully", http.StatusCreated)
}

func AdminGetAllOtherUsers(w http.ResponseWriter, r *http.Request) {
	query := req.GetRequestQueryItem(r, "tag")
	// Name search, used by the blacklist add/edit screens' outsider picker
	// (C13) to find an existing OtherUsers record by name instead of a raw id.
	search := req.GetRequestQueryItem(r, "search")
	lim := req.GetRequestQueryItem(r, "limit")
	limit, err := strconv.Atoi(lim)
	if err != nil {
		limit = 10
	}
	// A separate "page" param — GetAllOtherUsers used to (incorrectly) parse
	// the tag string itself as a numeric page offset, which meant pagination
	// silently never advanced past page 0 for any tag-filtered query.
	page, err := strconv.Atoi(req.GetRequestQueryItem(r, "page"))
	if err != nil || page < 0 {
		page = 0
	}
	otherUsers, err := usecase.GetAllOtherUsers(query, search, page, limit)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, otherUsers, "Other users retrieved successfully", http.StatusOK)
}

func AdminEditOtherUser(w http.ResponseWriter, r *http.Request) {
	db := database.GetDB()
	item, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid user ID", http.StatusBadRequest)
		return
	}
	var user userModel.OtherUsers
	err = db.Where("id = ?", intID).First(&user).Error // explicit: id 0 must not mean "the first row"
	if err != nil {
		req.SendSuccessResponse(w, false, nil, exception.HandleDBError(err).Error(), http.StatusBadRequest)
		return
	}
	// The body is copied over the loaded record; keep its id and creator so the
	// edit can only ever change THIS record (an `id` in the body would redirect
	// the save onto a different one).
	originalID, originalCreatorID := user.ID, user.CreatorId
	req.GetRequestBody(r, &user)
	user.ID, user.CreatorId = originalID, originalCreatorID
	// AdminCreateOtherUser validates Name/Identity/Contact/Tag; this edit
	// path never did, so a request could blank required fields or set an
	// invalid Tag in a way create would have rejected outright.
	if err := user.ValidateOtherUserCreate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	editor := req.GetLoggedInUser(r)
	otherUser, err := usecase.EditOtherUser(user, uint(intID), editor)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, otherUser, "Other user edited successfully", http.StatusOK)
}

func AdminuploadHandler(w http.ResponseWriter, r *http.Request) {
	// Parse form with max memory
	err := r.ParseMultipartForm(10 << 20) // 10 MB
	if err != nil {
		// G7f: was the raw multipart-parser error.
		req.SendSuccessResponse(w, false, nil, "invalid upload - please choose a file and try again", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)

	file, _, err := r.FormFile("csvFile")
	if err != nil {
		// G7f: was the raw stdlib error.
		req.SendSuccessResponse(w, false, nil, "no CSV file was found in the upload", http.StatusBadRequest)
		return
	}
	defer file.Close()
	createdUsers, err := usecase.AdminUploadUsersFromCSV(file, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, createdUsers, "Users created successfully", http.StatusCreated)
}

func AdminGetAuditLogsForUser(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid user ID", http.StatusBadRequest)
		return
	}
	audits, err := usecase.AdminGetAuditLogsForUser(uint(intID))
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, audits, "Audit logs retrieved successfully", http.StatusOK)
}

// AdminGetAllAuditLogs returns a paginated, system-wide activity feed —
// unlike AdminGetAuditLogsForUser, no user_id is required.
func AdminGetAllAuditLogs(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(req.GetRequestQueryItem(r, "page"))
	limit, _ := strconv.Atoi(req.GetRequestQueryItem(r, "limit"))
	action := req.GetRequestQueryItem(r, "action")
	audits, total, err := usecase.AdminGetAllAuditLogs(page, limit, action)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	// A17c: a real, system-wide count of failures, not just the current page.
	failedTotal, err := usecase.AdminCountAuditFailures(action)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	data := map[string]interface{}{
		"audits":       audits,
		"total":        total,
		"failed_total": failedTotal,
	}
	req.SendSuccessResponse(w, true, data, "Audit logs retrieved successfully", http.StatusOK)
}

// AdminAnalytics returns high-level metrics about users and activities
func AdminAnalytics(w http.ResponseWriter, r *http.Request) {
	stats, err := usecase.GetAnalytics()
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, stats, "analytics retrieved", http.StatusOK)
}
