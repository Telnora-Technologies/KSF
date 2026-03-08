package api

import (
	"net/http"
	"strconv"
	"time"

	"github.com/ksf-service/pkg/shifts/model"
	"github.com/ksf-service/pkg/shifts/usecase"
	req "github.com/ksf-service/utils/http"
)

// CreateShift handles creating a new shift
func CreateShift(w http.ResponseWriter, r *http.Request) {
	request := model.Shift{}
	req.GetRequestBody(r, &request)
	admin := req.GetLoggedInUser()
	request.Creator = &admin
	request.CreatorId = admin.ID
	err := request.ValidateCreate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	shift, err := usecase.CreateShift(request)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shift, "Shift created successfully", http.StatusCreated)
}

// ModifyShiftTime handles updating a shift's time window
func ModifyShiftTime(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "shift_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid shift ID", http.StatusBadRequest)
		return
	}

	type body struct {
		StartTime string `json:"start_time"`
		EndTime   string `json:"end_time"`
	}
	b := body{}
	req.GetRequestBody(r, &b)
	if b.StartTime == "" || b.EndTime == "" {
		req.SendSuccessResponse(w, false, nil, "start_time and end_time are required", http.StatusBadRequest)
		return
	}
	// parse RFC3339
	start, err := time.Parse(time.RFC3339, b.StartTime)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid start_time format; use RFC3339", http.StatusBadRequest)
		return
	}
	end, err := time.Parse(time.RFC3339, b.EndTime)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid end_time format; use RFC3339", http.StatusBadRequest)
		return
	}

	shift, err := usecase.ModifyShiftTime(uint(intID), start, end)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shift, "Shift time modified successfully", http.StatusOK)
}

// AssignShiftToPersonnel assigns a shift to a user
func AssignShiftToPersonnel(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "shift_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid shift ID", http.StatusBadRequest)
		return
	}
	type assignBody struct {
		UserId uint `json:"user_id"`
	}
	b := assignBody{}
	req.GetRequestBody(r, &b)
	if b.UserId == 0 {
		req.SendSuccessResponse(w, false, nil, "user_id is required", http.StatusBadRequest)
		return
	}
	shift, err := usecase.AssignShiftToPersonnel(uint(intID), b.UserId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shift, "Shift assigned to personnel successfully", http.StatusOK)
}

// AddSpecialDutyTag adds or updates a shift's special duty tag
func AddSpecialDutyTag(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "shift_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid shift ID", http.StatusBadRequest)
		return
	}
	type tagBody struct {
		Tag string `json:"tag"`
	}
	b := tagBody{}
	req.GetRequestBody(r, &b)
	if b.Tag == "" {
		req.SendSuccessResponse(w, false, nil, "tag is required", http.StatusBadRequest)
		return
	}
	shift, err := usecase.AddSpecialDutyTag(uint(intID), b.Tag)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shift, "Special duty tag updated successfully", http.StatusOK)
}

// GetShiftsByUser returns all shifts assigned to a user ID
func GetShiftsByUser(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil || intID <= 0 {
		req.SendSuccessResponse(w, false, nil, "Invalid user ID", http.StatusBadRequest)
		return
	}
	shifts, err := usecase.GetShiftsByUser(uint(intID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shifts, "Shifts retrieved successfully", http.StatusOK)
}

func GetAllShifts(w http.ResponseWriter, r *http.Request) {
	shifts, err := usecase.GetAllShifts()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shifts, "All shifts retrieved successfully", http.StatusOK)
}
