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
	bound := model.Shift{}
	req.GetRequestBody(r, &bound)
	// Keep only what the caller may choose (no id, status or check-in data).
	request := usecase.NewShiftFromRequest(bound)
	admin := req.GetLoggedInUser(r)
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

	actor := req.GetLoggedInUser(r)
	shift, err := usecase.ModifyShiftTime(uint(intID), start, end, actor)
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
	actor := req.GetLoggedInUser(r)
	shift, err := usecase.AssignShiftToPersonnel(uint(intID), b.UserId, actor)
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
	shift, err := usecase.AddSpecialDutyTag(uint(intID), b.Tag, req.GetLoggedInUser(r))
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

	// Security Check: Only allow users to view their own shifts unless they are Admin or Unit Head
	user := req.GetLoggedInUser(r)
	isPrivileged := false
	for _, role := range user.Roles {
		if role.Role != nil && (role.Role.Name == "admin" || role.Role.Name == "unit_head") {
			isPrivileged = true
			break
		}
	}

	if !isPrivileged && user.ID != uint(intID) {
		req.SendSuccessResponse(w, false, nil, "Unauthorized access: You can only view your own shifts", http.StatusForbidden)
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
	shifts, err := usecase.GetAllShifts(req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shifts, "All shifts retrieved successfully", http.StatusOK)
}

func BatchCreateShifts(w http.ResponseWriter, r *http.Request) {
	request := model.BatchShiftRequest{}
	req.GetRequestBody(r, &request)
	admin := req.GetLoggedInUser(r)

	shifts, err := usecase.BatchCreateShifts(admin, request)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shifts, "Batch shifts created successfully", http.StatusCreated)
}

// CompleteShift marks a shift as completed
func CompleteShift(w http.ResponseWriter, r *http.Request) {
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
	shift, err := usecase.CompleteShift(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shift, "Shift marked as completed", http.StatusOK)
}

// DeleteShift removes a shift
func DeleteShift(w http.ResponseWriter, r *http.Request) {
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
	err = usecase.DeleteShift(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Shift deleted successfully", http.StatusOK)
}

// BatchDeleteShifts deletes multiple shifts
func BatchDeleteShifts(w http.ResponseWriter, r *http.Request) {
	type body struct {
		IDs []uint `json:"ids"`
	}
	b := body{}
	req.GetRequestBody(r, &b)
	if len(b.IDs) == 0 {
		req.SendSuccessResponse(w, false, nil, "ids are required", http.StatusBadRequest)
		return
	}
	err := usecase.BatchDeleteShifts(b.IDs, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Batch shifts deleted successfully", http.StatusOK)
}

// StartShift lets the logged-in personnel check in to their shift
func StartShift(w http.ResponseWriter, r *http.Request) {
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
	user := req.GetLoggedInUser(r)
	shift, err := usecase.StartShift(uint(intID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shift, "Shift started successfully", http.StatusOK)
}

// EndShift lets the logged-in personnel check out of their shift
func EndShift(w http.ResponseWriter, r *http.Request) {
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
	user := req.GetLoggedInUser(r)
	shift, err := usecase.EndShift(uint(intID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shift, "Shift ended successfully", http.StatusOK)
}

// GetOnDutyPersonnel returns all currently active shifts, optionally filtered by unit
func GetOnDutyPersonnel(w http.ResponseWriter, r *http.Request) {
	unit := r.URL.Query().Get("unit")
	shifts, err := usecase.GetOnDutyPersonnel(unit, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, shifts, "On-duty personnel retrieved successfully", http.StatusOK)
}

// BatchCompleteShifts completes multiple shifts
func BatchCompleteShifts(w http.ResponseWriter, r *http.Request) {
	type body struct {
		IDs []uint `json:"ids"`
	}
	b := body{}
	req.GetRequestBody(r, &b)
	if len(b.IDs) == 0 {
		req.SendSuccessResponse(w, false, nil, "ids are required", http.StatusBadRequest)
		return
	}
	err := usecase.BatchCompleteShifts(b.IDs, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Batch shifts completed successfully", http.StatusOK)
}
