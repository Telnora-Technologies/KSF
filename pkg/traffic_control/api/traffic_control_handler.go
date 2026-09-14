package api

import (
	"log"
	"net/http"
	"strconv"
	"time"

	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	"github.com/ksf-service/pkg/traffic_control/usecase"
	"github.com/ksf-service/utils/exception"
	req "github.com/ksf-service/utils/http"
)

// CheckNumberPlate handler returns an OtherUsers by plate number if found
func CheckNumberPlate(w http.ResponseWriter, r *http.Request) {
	number, err := req.GetRequestParams(r, "number")
	if err != nil || number == "" {
		req.SendSuccessResponse(w, false, nil, "invalid or missing number parameter", http.StatusBadRequest)
		return
	}
	history, err := usecase.CheckNumberPlate(number)
	if err != nil {
		// map DB errors to client response
		if exception.HandleDBError(err).Error() == "record not found" {
			req.SendSuccessResponse(w, false, nil, "record not found", http.StatusNotFound)
			return
		}
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, history, "number plate history retrieved", http.StatusOK)
}

// CreateParkingZone creates a new parking zone
func CreateParkingZone(w http.ResponseWriter, r *http.Request) {
	var body tcModel.ParkingZoneRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	zone, err := usecase.CreateParkingZone(body, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "parking zone created", http.StatusCreated)
}

// GetAllParkingZones returns all parking zones
func GetAllParkingZones(w http.ResponseWriter, r *http.Request) {
	zones, err := usecase.GetAllParkingZones()
	if err != nil {
		log.Println("---error", err)
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zones, "parking zones retrieved", http.StatusOK)
}

// CreateAssignment handles parking zone assignment (entry)
func CreateAssignment(w http.ResponseWriter, r *http.Request) {
	var body tcModel.CreateAssignmentRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	rec, err := usecase.CreateAssignment(body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, rec, "assignment created", http.StatusCreated)
}

// MarkAssignmentExit marks an assignment exit time (now or provided)
func MarkAssignmentExit(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid assignment id", http.StatusBadRequest)
		return
	}
	// Optional exit_time in body
	var body tcModel.ExitAssignmentRequest
	_ = req.GetRequestBody(r, &body)
	var exit *time.Time
	if body.ExitTime != nil {
		exit = body.ExitTime
	}
	rec, err := usecase.MarkAssignmentExit(uint(id64), exit)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, rec, "assignment closed", http.StatusOK)
}

// GetZoneCapacity returns capacity and current occupancy
func GetZoneCapacity(w http.ResponseWriter, r *http.Request) {
	zoneStr, err := req.GetRequestParams(r, "zone_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	zid, err := strconv.ParseUint(zoneStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid zone id", http.StatusBadRequest)
		return
	}
	zone, err := usecase.GetZoneCapacity(uint(zid))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "zone capacity retrieved", http.StatusOK)
}

// UpdateZoneCapacity updates zone capacity
func UpdateZoneCapacity(w http.ResponseWriter, r *http.Request) {
	zoneStr, err := req.GetRequestParams(r, "zone_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	zid, err := strconv.ParseUint(zoneStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid zone id", http.StatusBadRequest)
		return
	}
	type payload struct {
		Capacity int `json:"capacity"`
	}
	p := payload{}
	if err := req.GetRequestBody(r, &p); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	zone, err := usecase.UpdateZoneCapacity(uint(zid), p.Capacity)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "zone capacity updated", http.StatusOK)
}

// SetZoneOpenClose opens or closes a zone
func SetZoneOpenClose(w http.ResponseWriter, r *http.Request) {
	zoneStr, err := req.GetRequestParams(r, "zone_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	zid, err := strconv.ParseUint(zoneStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid zone id", http.StatusBadRequest)
		return
	}
	type payload struct {
		Open bool `json:"open"`
	}
	p := payload{}
	if err := req.GetRequestBody(r, &p); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	zone, err := usecase.SetZoneOpenClose(uint(zid), p.Open)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	msg := "zone closed"
	if zone.IsOpen {
		msg = "zone opened"
	}
	req.SendSuccessResponse(w, true, zone, msg, http.StatusOK)
}

// CreateVehicle registers a vehicle to an owner (OtherUser)
func CreateVehicle(w http.ResponseWriter, r *http.Request) {
	var body tcModel.VehicleRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	v, err := usecase.CreateVehicle(body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, v, "vehicle registered", http.StatusCreated)
}

// GetAllVehicles lists all registered vehicles
func GetAllVehicles(w http.ResponseWriter, r *http.Request) {
	vs, err := usecase.GetAllVehicles()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, vs, "vehicles retrieved", http.StatusOK)
}

// UpdateVehicleOwner assigns/updates vehicle owner
func UpdateVehicleOwner(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "vehicle_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid vehicle id", http.StatusBadRequest)
		return
	}
	type payload struct {
		OwnerId uint `json:"owner_id"`
	}
	p := payload{}
	if err := req.GetRequestBody(r, &p); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if p.OwnerId == 0 {
		req.SendSuccessResponse(w, false, nil, "owner_id is required", http.StatusBadRequest)
		return
	}
	v, err := usecase.UpdateVehicleOwner(uint(id64), p.OwnerId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, v, "vehicle owner updated", http.StatusOK)
}

// UpdateVehicleStatus sets a vehicle's clearance status (pending/cleared/blocked)
func UpdateVehicleStatus(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "vehicle_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid vehicle id", http.StatusBadRequest)
		return
	}
	type payload struct {
		Status string `json:"status"`
	}
	p := payload{}
	if err := req.GetRequestBody(r, &p); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	v, err := usecase.UpdateVehicleStatus(uint(id64), p.Status)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, v, "vehicle status updated", http.StatusOK)
}

// RecordVehicleActivity records a vehicle entry or exit
func RecordVehicleActivity(w http.ResponseWriter, r *http.Request) {
	var body tcModel.VehicleActivityRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	activity, err := usecase.RecordVehicleActivity(body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	msg := "vehicle exit recorded"
	if body.ActivityType == "entry" {
		msg = "vehicle entry recorded"
	}
	req.SendSuccessResponse(w, true, activity, msg, http.StatusCreated)
}

// GetVehicleActivityStatistics returns statistics for a vehicle
func GetVehicleActivityStatistics(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "vehicle_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid vehicle id", http.StatusBadRequest)
		return
	}
	stats, err := usecase.GetVehicleActivityStatistics(uint(id64))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, stats, "vehicle activity statistics retrieved", http.StatusOK)
}

// GetVehicleActivityHistory returns activity history for a vehicle
func GetVehicleActivityHistory(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "vehicle_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id64, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid vehicle id", http.StatusBadRequest)
		return
	}
	// Optional limit query parameter
	limitStr := req.GetRequestQueryItem(r, "limit")
	limit := 0
	if limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}
	history, err := usecase.GetVehicleActivityHistory(uint(id64), limit)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, history, "vehicle activity history retrieved", http.StatusOK)
}
