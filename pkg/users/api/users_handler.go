package api

import (
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	bulkjobModel "github.com/ksf-service/pkg/bulkjob/model"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/pkg/users/usecase"
	req "github.com/ksf-service/utils/http"
	"github.com/ksf-service/utils/token"
)

func GetAllRoles(w http.ResponseWriter, r *http.Request) {
	roles, err := usecase.GetAllRoles()
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, roles, "Roles retrieved successfully", http.StatusOK)
}

// AssignRoleHead designates a user as the head of a functional role (e.g.
// "who heads Access Control"). The target user must already hold that role.
func AssignRoleHead(w http.ResponseWriter, r *http.Request) {
	request := struct {
		RoleId uint `json:"role_id"`
		UserId uint `json:"user_id"`
	}{}
	req.GetRequestBody(r, &request)

	if request.RoleId == 0 {
		req.SendSuccessResponse(w, false, nil, "role_id is required", http.StatusBadRequest)
		return
	}
	if request.UserId == 0 {
		req.SendSuccessResponse(w, false, nil, "user_id is required", http.StatusBadRequest)
		return
	}

	admin := req.GetLoggedInUser(r)
	role, err := usecase.AssignRoleHead(request.RoleId, request.UserId, admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, role, "Role head assigned successfully", http.StatusOK)
}

// RemoveRoleHead clears the head of a functional role.
func RemoveRoleHead(w http.ResponseWriter, r *http.Request) {
	roleId, err := req.GetRequestParams(r, "roleId")
	if err != nil || roleId == "" {
		req.SendSuccessResponse(w, false, nil, "role_id is required", http.StatusBadRequest)
		return
	}
	roleIdInt, err := strconv.Atoi(roleId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid role_id", http.StatusBadRequest)
		return
	}

	admin := req.GetLoggedInUser(r)
	role, err := usecase.RemoveRoleHead(uint(roleIdInt), admin)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, role, "Role head removed successfully", http.StatusOK)
}

// UsersHandler handles HTTP requests
func CreatUsers(w http.ResponseWriter, r *http.Request) {
	// Public self-registration is disabled: this route needs no login, and it
	// let anyone create an account with any role except admin/gideon/unit_head
	// (including monitoring_evaluation and the physical-security roles).
	// Accounts are created only by an Admin (POST /admin/register or the bulk
	// import); no app uses this endpoint.
	req.SendSuccessResponse(w, false, nil, "Self-registration is disabled — accounts are created by an Admin", http.StatusForbidden)
}

// AdminCreateUser creates a user account — Admin-only (see the dedicated
// adminCreateRoute in users_router.go): unlike self-registration
// (CreatUsers), a photo isn't required here; the user uploads their own
// after first login (PATCH /api/v1/user/photo).
func AdminCreateUser(w http.ResponseWriter, r *http.Request) {
	user := userModel.Users{}
	request := userModel.UserRequest{}
	req.GetRequestBody(r, &request)
	err := request.ValidateAdminCreateUser()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	// Belt-and-braces: the route is already Admin-only, but this also keeps
	// non-admin callers of ValidatePrivilegedRoleGrant's other entry point
	// (UpdateUserRole, for existing users) from granting admin/gideon/unit_head.
	if err := usecase.ValidatePrivilegedRoleGrant(req.GetLoggedInUser(r), request.Roles); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	user.Firstname = request.Firstname
	user.Lastname = request.Lastname
	user.Othername = request.Othername
	user.UserName = request.UserName
	user.Password = request.Password
	user.Contact = request.Contact
	user.Photo = request.Photo
	if request.Email != "" {
		user.Email = &request.Email
	}
	user.Rank = request.Rank
	// The Admin chose this password, so the person must replace it with their
	// own the first time they sign in.
	user.MustChangePassword = true
	user, err = usecase.RegisterUser(user, request.Roles)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	admin := req.GetLoggedInUser(r)
	userrepo.UpdateAuditLogAbout(admin, user.ID, "create_user",
		fmt.Sprintf("%s created the account of %s", admin.AuditName(), user.AuditName()))
	req.SendSuccessResponse(w, true, user, "User created successfully", http.StatusCreated)
}

// BulkCreateUsers creates one account per row of an uploaded CSV
// (firstname, lastname, email, phone, role, unit columns) — Admin-only,
// since this is a bulk version of AdminCreateUser's privileged-role check.
// The CSV is validated and parsed synchronously, but the actual per-row
// account creation runs in the background (each row hashes a password and
// hits the DB, which is too slow to hold one HTTP request open for a large
// file) — this returns a job id immediately; poll it via
// GetBulkImportJobStatus.
func BulkCreateUsers(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(10 << 20); err != nil { // 10 MB
		// G7f: was the raw multipart-parser error.
		req.SendSuccessResponse(w, false, nil, "invalid upload - please choose a file and try again", http.StatusBadRequest)
		return
	}
	file, _, err := r.FormFile("csvFile")
	if err != nil {
		// G7f: was the raw stdlib error.
		req.SendSuccessResponse(w, false, nil, "no CSV file was found in the upload", http.StatusBadRequest)
		return
	}
	defer file.Close()
	job, err := usecase.BulkCreateUsersFromCSV(file, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, bulkjobUsecase.ToResponse(job), "Bulk import started", http.StatusAccepted)
}

// GetBulkImportJobStatus lets the client poll progress/results for a job
// started by BulkCreateUsers.
func GetBulkImportJobStatus(w http.ResponseWriter, r *http.Request) {
	jobId, err := strconv.ParseUint(mux.Vars(r)["job_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid job_id", http.StatusBadRequest)
		return
	}
	job, err := bulkjobUsecase.GetJob(uint(jobId), "user_register", req.GetLoggedInUser(r).ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "job not found", http.StatusNotFound)
		return
	}
	response := bulkjobUsecase.ToResponse(job)
	req.SendSuccessResponse(w, true, response, "job status retrieved", http.StatusOK)
	// The one-time passwords have now been handed over: erase them from the
	// database so they are not kept in readable form.
	if job.Status == bulkjobModel.StatusCompleted {
		bulkjobUsecase.ScrubTempPasswords(job.ID)
	}
}

func Login(w http.ResponseWriter, r *http.Request) {
	request := userModel.UserRequest{}
	req.GetRequestBody(r, &request)
	err := request.ValidateLogin()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	users := userModel.Users{
		UserName: request.UserName,
		Password: request.Password,
	}

	users, jwt, err := usecase.LoginUser(users)
	if err != nil {
		// A locked username is 429 (with a Retry-After header), not a plain 400,
		// so the phone can tell "try again later" from "wrong password".
		if wait, locked := usecase.LoginRetryAfter(err); locked {
			w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())))
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusTooManyRequests)
			return
		}
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	// Store token in Redis on successful login
	err = token.StoreToken(jwt, users.ID)
	if err != nil {
		log.Println("error storing session:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	data := make(map[string]interface{})
	data["user"] = users
	data["token"] = jwt
	req.SendSuccessResponse(w, true, data, "Login successful", 200)
}

func GetUser(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	user.GetRoles()
	req.SendSuccessResponse(w, true, user, "user info retrieved", 200)
}

func AddOrUpdateUserLocation(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	address := userModel.CurrentLocation{}
	req.GetRequestBody(r, &address)
	// Keep only the reported position (no id: that would overwrite another record).
	address = usecase.NewLocationFromRequest(address)
	err := address.ValidateUpdateLocation()
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	users, err := usecase.AddOrUpdateAddress(address, user)
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, users, "Location updated successfully", 200)
}

func GetAllUsersLocationsHandler(w http.ResponseWriter, r *http.Request) {
	users, err := usecase.GetAllUsersLocations(req.GetLoggedInUser(r))
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, usecase.ErrForbidden) {
			status = http.StatusForbidden
		}
		req.SendErrorResponse(w, err.Error(), status)
		return
	}
	req.SendSuccessResponse(w, true, users, "Users locations retrieved successfully", http.StatusOK)
}

func GetUserLocationHistoryHandler(w http.ResponseWriter, r *http.Request) {
	userIdStr, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID", http.StatusBadRequest)
		return
	}
	userId, err := strconv.ParseUint(userIdStr, 10, 32)
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID format", http.StatusBadRequest)
		return
	}

	limit := 0
	if limitStr := r.URL.Query().Get("limit"); limitStr != "" {
		if parsed, err := strconv.Atoi(limitStr); err == nil {
			limit = parsed
		}
	}

	history, err := usecase.GetUserLocationHistory(uint(userId), limit, req.GetLoggedInUser(r))
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, usecase.ErrForbidden) {
			status = http.StatusForbidden
		}
		req.SendErrorResponse(w, err.Error(), status)
		return
	}
	req.SendSuccessResponse(w, true, history, "Location history retrieved successfully", http.StatusOK)
}

func Logout(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)

	// Extract token from Authorization header
	authHeader := req.GetRequestHeaderItem(r, "Authorization")
	if authHeader == "" {
		req.SendSuccessResponse(w, false, nil, "Authorization header not found", http.StatusBadRequest)
		return
	}

	extractedToken, err := token.ExtractTokenFromHeader(authHeader)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	// Invalidate token in Redis
	err = token.InvalidateToken(extractedToken)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	usecase.DisconnectChatSockets(user.ID, "logged_out")

	// G10: this used to also call usecase.LogoutUser(user), which overwrote
	// LastLogin with the current moment on every sign-out. That field is
	// shown on the frontend as "Last seen" - so someone who had just SIGNED
	// OUT was shown as "Last seen: Just now", indistinguishable from someone
	// actively working right now. LastLogin is left untouched here so it
	// only ever reflects a real, actual login.
	usecase.UpdateUserLogoutAudit(user)
	req.SendSuccessResponse(w, true, nil, "Logout successful", http.StatusOK)
}

func GetUserCountHandler(w http.ResponseWriter, r *http.Request) {
	total, byRole, byDept, err := usecase.GetUserCounts(req.GetLoggedInUser(r))
	if err != nil {
		log.Println("internal server error:", err)
		req.SendErrorResponse(w, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	data := map[string]interface{}{
		"total":         total,
		"by_role":       byRole,
		"by_department": byDept,
	}
	req.SendSuccessResponse(w, true, data, "User counts retrieved successfully", http.StatusOK)
}

func GetUserActivityLogsHandler(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	action := query.Get("action")
	from := query.Get("from")
	to := query.Get("to")

	var userID *uint
	if userIDStr := query.Get("user_id"); userIDStr != "" {
		id, err := strconv.ParseUint(userIDStr, 10, 32)
		if err != nil {
			req.SendErrorResponse(w, "Invalid user_id", http.StatusBadRequest)
			return
		}
		uid := uint(id)
		userID = &uid
	}

	logs, err := usecase.GetUserActivityLogs(userID, action, from, to, req.GetLoggedInUser(r))
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, usecase.ErrForbidden) {
			status = http.StatusForbidden
		}
		req.SendErrorResponse(w, err.Error(), status)
		return
	}
	req.SendSuccessResponse(w, true, logs, "Activity logs retrieved successfully", http.StatusOK)
}

func UpdateUserRoleHandler(w http.ResponseWriter, r *http.Request) {
	// Get user ID from URL parameters
	userIDStr, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID", http.StatusBadRequest)
		return
	}

	userID, err := strconv.ParseUint(userIDStr, 10, 32)
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID format", http.StatusBadRequest)
		return
	}

	// Parse request body
	var request struct {
		Roles []uint `json:"roles"`
	}
	req.GetRequestBody(r, &request)

	// An empty list is valid: it clears the user's Admin/M&E roles (the only
	// ones this editor manages) and leaves everything else as it is.

	// Get admin user for audit logging
	admin := req.GetLoggedInUser(r)

	// Update user roles
	err = usecase.UpdateUserRole(uint(userID), request.Roles, admin)
	if errors.Is(err, usecase.ErrFinanceCap) {
		req.SendSuccessResponse(w, false, nil, usecase.FinanceCapMessage, http.StatusBadRequest)
		return
	}
	// The protected Finance seat: the plain sentence, never a crash.
	if errors.Is(err, usecase.ErrSeatProtected) || errors.Is(err, usecase.ErrAdminFinanceSplit) || errors.Is(err, usecase.ErrSeatNeedsApproval) {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err != nil {
		log.Println("internal server error:", err)
		req.SendErrorResponse(w, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, nil, "User roles updated successfully", http.StatusOK)
}

// ResetUserPasswordHandler lets an Admin set a temporary password for someone
// who has forgotten theirs. The temporary password is returned once, in this
// response only.
func ResetUserPasswordHandler(w http.ResponseWriter, r *http.Request) {
	userIDStr, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID", http.StatusBadRequest)
		return
	}
	userID, err := strconv.ParseUint(userIDStr, 10, 32)
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID format", http.StatusBadRequest)
		return
	}

	temp, err := usecase.AdminResetPassword(uint(userID), req.GetLoggedInUser(r))
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, usecase.ErrForbidden) {
			status = http.StatusForbidden
		}
		req.SendErrorResponse(w, err.Error(), status)
		return
	}
	req.SendSuccessResponse(w, true, map[string]string{"temp_password": temp}, "Password reset. Give the temporary password to the person; it is shown only once.", http.StatusOK)
}

func UpdateUserHandler(w http.ResponseWriter, r *http.Request) {
	// Get user ID from URL parameters
	userIDStr, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID", http.StatusBadRequest)
		return
	}

	userID, err := strconv.ParseUint(userIDStr, 10, 32)
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID format", http.StatusBadRequest)
		return
	}

	// Parse request body
	request := userModel.UserRequest{}
	req.GetRequestBody(r, &request)

	// Validate update user request
	if err := request.ValidateUpdateUser(); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	// Get admin user for audit logging
	admin := req.GetLoggedInUser(r)

	// Update user
	user, err := usecase.UpdateUser(uint(userID), request, admin)
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, usecase.ErrForbidden) {
			status = http.StatusForbidden
		}
		req.SendErrorResponse(w, err.Error(), status)
		return
	}

	req.SendSuccessResponse(w, true, user, "User updated successfully", http.StatusOK)
}

func DeleteUserHandler(w http.ResponseWriter, r *http.Request) {
	// Get user ID from URL parameters
	userIDStr, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID", http.StatusBadRequest)
		return
	}

	userID, err := strconv.ParseUint(userIDStr, 10, 32)
	if err != nil {
		req.SendErrorResponse(w, "Invalid user ID format", http.StatusBadRequest)
		return
	}

	// Get admin user for audit logging
	admin := req.GetLoggedInUser(r)

	// Delete user
	err = usecase.DeleteUser(uint(userID), admin)
	if err != nil {
		// A refusal (not allowed, or would lock everyone out) is a 403, not a
		// server crash; the phone shows its message.
		status := http.StatusInternalServerError
		if errors.Is(err, usecase.ErrForbidden) {
			status = http.StatusForbidden
		}
		req.SendErrorResponse(w, err.Error(), status)
		return
	}

	req.SendSuccessResponse(w, true, nil, "User deleted successfully", http.StatusOK)
}

func UpdateUserPhotoHandler(w http.ResponseWriter, r *http.Request) {
	// Get logged in user
	user := req.GetLoggedInUser(r)

	// Parse request body
	var request struct {
		Photo string `json:"photo"`
	}
	req.GetRequestBody(r, &request)

	// Validate photo URL
	if request.Photo == "" {
		req.SendErrorResponse(w, "Photo URL is required", http.StatusBadRequest)
		return
	}

	// Update user photo
	updatedUser, err := usecase.UpdateUserPhoto(user.ID, request.Photo)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendErrorResponse(w, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, updatedUser, "Photo updated successfully", http.StatusOK)
}

func ChangePasswordHandler(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)

	request := userModel.ChangePasswordRequest{}
	req.GetRequestBody(r, &request)

	if err := request.Validate(); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	currentToken, _ := token.ExtractTokenFromHeader(r.Header.Get("Authorization"))
	if err := usecase.ChangePassword(user.ID, request.OldPassword, request.NewPassword, currentToken); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Password changed successfully", http.StatusOK)
}
