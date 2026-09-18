package api

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/pkg/users/usecase"
	req "github.com/ksf-service/utils/http"
	"github.com/ksf-service/utils/token"
)

func GetAllRoles(w http.ResponseWriter, r *http.Request) {
	roles, err := usecase.GetAllRoles()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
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
	user := userModel.Users{}
	request := userModel.UserRequest{}
	req.GetRequestBody(r, &request)
	err := request.ValidateCreateUser()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	// This is the public, unauthenticated registration endpoint — unlike
	// AdminCreateUser, there's no admin/gideon/unit_head caller vouching for
	// the requested roles, so privileged roles must be blocked here.
	if err := usecase.ValidateSelfRegistrationRoles(request.Roles); err != nil {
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
	user, err = usecase.RegisterUser(user, request.Roles)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	// Send success response
	req.SendSuccessResponse(w, true, user, "User created successfully", http.StatusCreated)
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
	user, err = usecase.RegisterUser(user, request.Roles)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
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
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	file, _, err := r.FormFile("csvFile")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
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
	job, err := bulkjobUsecase.GetJob(uint(jobId))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "job not found", http.StatusNotFound)
		return
	}
	req.SendSuccessResponse(w, true, bulkjobUsecase.ToResponse(job), "job status retrieved", http.StatusOK)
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
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	// Store token in Redis on successful login
	err = token.StoreToken(jwt, users.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Error storing session: "+err.Error(), http.StatusInternalServerError)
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
	user.AttachUnit()
	user.AttachSubUnit()
	req.SendSuccessResponse(w, true, user, "user info retrieved", 200)
}

func AddOrUpdateUserLocation(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	address := userModel.CurrentLocation{}
	req.GetRequestBody(r, &address)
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
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}

	// Update last login and audit log
	err = usecase.LogoutUser(user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	usecase.UpdateUserLogoutAudit(user)
	req.SendSuccessResponse(w, true, nil, "Logout successful", http.StatusOK)
}

func GetUserCountHandler(w http.ResponseWriter, r *http.Request) {
	total, byRole, byDept, err := usecase.GetUserCounts(req.GetLoggedInUser(r))
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusInternalServerError)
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

	// Validate roles
	if len(request.Roles) == 0 {
		req.SendErrorResponse(w, "At least one role is required", http.StatusBadRequest)
		return
	}

	// Get admin user for audit logging
	admin := req.GetLoggedInUser(r)

	// Update user roles
	err = usecase.UpdateUserRole(uint(userID), request.Roles, admin)
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, nil, "User roles updated successfully", http.StatusOK)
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
		req.SendErrorResponse(w, err.Error(), http.StatusInternalServerError)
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
		req.SendErrorResponse(w, err.Error(), http.StatusInternalServerError)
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
		req.SendErrorResponse(w, err.Error(), http.StatusInternalServerError)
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

	if err := usecase.ChangePassword(user.ID, request.OldPassword, request.NewPassword); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Password changed successfully", http.StatusOK)
}
