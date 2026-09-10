package api

import (
	"net/http"
	"strconv"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/admin/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	req "github.com/ksf-service/utils/http"
)

// AdminHandler handles HTTP requests
func AdminRegisterUser(w http.ResponseWriter, r *http.Request) {
	user := userModel.Users{}
	request := userModel.UserRequest{}
	req.GetRequestBody(r, &request)
	err := request.ValidateAdminCreateUser()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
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
	user, err = userUsecase.RegisterUser(user, request.Roles)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, user, "User created successfully", http.StatusCreated)
}

func AdminGetUser(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user, err := usecase.GetUser(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, user, "User retrieved successfully", http.StatusOK)
}

func AdminGetAllUsers(w http.ResponseWriter, r *http.Request) {
	users, err := usecase.GetAllUsers(req.GetLoggedInUser())
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, users, "Users retrieved successfully", http.StatusOK)
}

func AdminCreateOtherUser(w http.ResponseWriter, r *http.Request) {
	otherUser := userModel.OtherUsers{}
	req.GetRequestBody(r, &otherUser)
	err := otherUser.ValidateOtherUserCreate()
	user := req.GetLoggedInUser()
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
	lim := req.GetRequestQueryItem(r, "limit")
	limit, err := strconv.Atoi(lim)
	if err != nil {
		limit = 10
	}
	otherUsers, err := usecase.GetAllOtherUsers(query, limit)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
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
	err = db.Where(&userModel.OtherUsers{ID: uint(intID)}).First(&user).Error
	if err != nil {
		req.SendSuccessResponse(w, false, nil, exception.HandleDBError(err).Error(), http.StatusBadRequest)
		return
	}
	req.GetRequestBody(r, &user)
	otherUser, err := usecase.EditOtherUser(user, uint(intID))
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
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser()

	file, _, err := r.FormFile("csvFile")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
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
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, audits, "Audit logs retrieved successfully", http.StatusOK)
}

// AdminAnalytics returns high-level metrics about users and activities
func AdminAnalytics(w http.ResponseWriter, r *http.Request) {
	stats, err := usecase.GetAnalytics()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, stats, "analytics retrieved", http.StatusOK)
}
