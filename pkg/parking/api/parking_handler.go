package api

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/parking/model"
	"github.com/ksf-service/pkg/parking/usecase"
	httputil "github.com/ksf-service/utils/http"
)

// ParkingHandler handles parking API requests
type ParkingHandler struct {
	useCase *usecase.ParkingUseCase
}

// NewParkingHandler creates a new instance of ParkingHandler
func NewParkingHandler(uc *usecase.ParkingUseCase) *ParkingHandler {
	return &ParkingHandler{useCase: uc}
}

// RecordTrafficParking records a vehicle in traffic parking
// POST /parking/traffic
func (h *ParkingHandler) RecordTrafficParking(w http.ResponseWriter, r *http.Request) {
	var req model.ParkingRequest
	err := json.NewDecoder(r.Body).Decode(&req)
	if err != nil {
		httputil.SendErrorResponse(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	// Get the logged-in user (officer)
	officer := httputil.GetLoggedInUser(r)
	if officer.ID == 0 {
		httputil.SendErrorResponse(w, "Unauthorized: Officer must be logged in", http.StatusUnauthorized)
		return
	}

	// Get officer's full name (FirstName + LastName)
	officerName := officer.Firstname + " " + officer.Lastname

	response, err := h.useCase.RecordTrafficParking(&req, officerName)
	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	httputil.SendSuccessResponse(w, true, response, "", http.StatusOK)
}

// RecordAccessParking records a vehicle in access parking
// POST /parking/access
func (h *ParkingHandler) RecordAccessParking(w http.ResponseWriter, r *http.Request) {
	var req model.ParkingRequest
	err := json.NewDecoder(r.Body).Decode(&req)
	if err != nil {
		httputil.SendErrorResponse(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	// Get the logged-in user (officer)
	officer := httputil.GetLoggedInUser(r)
	if officer.ID == 0 {
		httputil.SendErrorResponse(w, "Unauthorized: Officer must be logged in", http.StatusUnauthorized)
		return
	}

	// Get officer's full name (FirstName + LastName)
	officerName := officer.Firstname + " " + officer.Lastname

	response, err := h.useCase.RecordAccessParking(&req, officerName)
	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	httputil.SendSuccessResponse(w, true, response, "", http.StatusOK)
}

// UpdateParkingStatus updates the status of a parking record
// PATCH /parking/{id}/status
func (h *ParkingHandler) UpdateParkingStatus(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 64)
	if err != nil {
		httputil.SendErrorResponse(w, "Invalid parking ID", http.StatusBadRequest)
		return
	}

	var req model.StatusUpdateRequest
	err = json.NewDecoder(r.Body).Decode(&req)
	if err != nil {
		httputil.SendErrorResponse(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	response, err := h.useCase.UpdateParkingStatus(uint(id), &req)
	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	httputil.SendSuccessResponse(w, true, response, "", http.StatusOK)
}

// GetParkingById retrieves a specific parking record
// GET /parking/{id}
func (h *ParkingHandler) GetParkingById(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 64)
	if err != nil {
		httputil.SendErrorResponse(w, "Invalid parking ID", http.StatusBadRequest)
		return
	}

	response, err := h.useCase.GetParkingById(uint(id))
	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusNotFound)
		return
	}

	httputil.SendSuccessResponse(w, true, response, "", http.StatusOK)
}

// GetTrafficParking retrieves traffic parking records with optional filters
// GET /parking/zone/traffic?sub_zone=A&status=PARKED&handled_by=officer_id
func (h *ParkingHandler) GetTrafficParking(w http.ResponseWriter, r *http.Request) {
	filters := make(map[string]interface{})

	if subZone := r.URL.Query().Get("sub_zone"); subZone != "" {
		filters["sub_zone"] = subZone
	}
	if status := r.URL.Query().Get("status"); status != "" {
		filters["status"] = status
	}
	if handledBy := r.URL.Query().Get("handled_by"); handledBy != "" {
		filters["handled_by"] = handledBy
	}

	records, err := h.useCase.GetTrafficParkingRecords(filters)
	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	data := map[string]interface{}{
		"data":  records,
		"count": len(records),
	}
	httputil.SendSuccessResponse(w, true, data, "", http.StatusOK)
}

// GetAccessParking retrieves access parking records with optional filters
// GET /parking/zone/access?sub_zone=VIP&status=PARKED&category=VIP&handled_by=officer_id
func (h *ParkingHandler) GetAccessParking(w http.ResponseWriter, r *http.Request) {
	filters := make(map[string]interface{})

	if subZone := r.URL.Query().Get("sub_zone"); subZone != "" {
		filters["sub_zone"] = subZone
	}
	if status := r.URL.Query().Get("status"); status != "" {
		filters["status"] = status
	}
	if handledBy := r.URL.Query().Get("handled_by"); handledBy != "" {
		filters["handled_by"] = handledBy
	}
	if category := r.URL.Query().Get("category"); category != "" {
		filters["category"] = category
	}

	records, err := h.useCase.GetAccessParkingRecords(filters)
	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	data := map[string]interface{}{
		"data":  records,
		"count": len(records),
	}
	httputil.SendSuccessResponse(w, true, data, "", http.StatusOK)
}

// GetCurrentlyParked retrieves all currently parked vehicles
// GET /parking/current?zone=TRAFFIC|ACCESS
func (h *ParkingHandler) GetCurrentlyParked(w http.ResponseWriter, r *http.Request) {
	zoneFilter := r.URL.Query().Get("zone")

	var records []model.ParkingResponse
	var err error

	if zoneFilter == "" {
		records, err = h.useCase.GetCurrentlyParkedVehicles()
	} else if zoneFilter == "TRAFFIC" {
		records, err = h.useCase.GetCurrentlyParkedByZone(model.TRAFFIC_ZONE)
	} else if zoneFilter == "ACCESS" {
		records, err = h.useCase.GetCurrentlyParkedByZone(model.ACCESS_ZONE)
	} else {
		httputil.SendErrorResponse(w, "Invalid zone filter", http.StatusBadRequest)
		return
	}

	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	data := map[string]interface{}{
		"data":  records,
		"count": len(records),
	}
	httputil.SendSuccessResponse(w, true, data, "", http.StatusOK)
}

// GetParkingByDateRange retrieves parking records within a date range
// GET /parking/range?start_date=2024-01-01T00:00:00Z&end_date=2024-01-31T23:59:59Z
func (h *ParkingHandler) GetParkingByDateRange(w http.ResponseWriter, r *http.Request) {
	startStr := r.URL.Query().Get("start_date")
	endStr := r.URL.Query().Get("end_date")

	if startStr == "" || endStr == "" {
		httputil.SendErrorResponse(w, "start_date and end_date are required", http.StatusBadRequest)
		return
	}

	startDate, err := time.Parse(time.RFC3339, startStr)
	if err != nil {
		httputil.SendErrorResponse(w, "Invalid start_date format", http.StatusBadRequest)
		return
	}

	endDate, err := time.Parse(time.RFC3339, endStr)
	if err != nil {
		httputil.SendErrorResponse(w, "Invalid end_date format", http.StatusBadRequest)
		return
	}

	records, err := h.useCase.GetParkingRecordsByDateRange(startDate, endDate)
	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	data := map[string]interface{}{
		"data":  records,
		"count": len(records),
	}
	httputil.SendSuccessResponse(w, true, data, "", http.StatusOK)
}

// GetParkingSummary retrieves parking statistics and summary
// GET /parking/summary
func (h *ParkingHandler) GetParkingSummary(w http.ResponseWriter, r *http.Request) {
	summary, err := h.useCase.GetParkingSummary()
	if err != nil {
		httputil.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	httputil.SendSuccessResponse(w, true, summary, "", http.StatusOK)
}
