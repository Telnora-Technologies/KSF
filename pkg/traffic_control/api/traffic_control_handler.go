package api

import (
	"log"
	"net/http"
	"strconv"
	"time"

	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	"github.com/ksf-service/pkg/traffic_control/usecase"
	req "github.com/ksf-service/utils/http"
)

// CheckNumberPlate answers "can this plate go through" for a checkpoint —
// an unregistered plate is a normal, valid answer (is_registered: false),
// not an error.
func CheckNumberPlate(w http.ResponseWriter, r *http.Request) {
	number, err := req.GetRequestParams(r, "number")
	if err != nil || number == "" {
		req.SendSuccessResponse(w, false, nil, "invalid or missing number parameter", http.StatusBadRequest)
		return
	}
	result, err := usecase.CheckNumberPlate(number)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, result, "plate check complete", http.StatusOK)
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
	zones, err := usecase.GetAllParkingZones(req.GetLoggedInUser(r))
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
	zone, err := usecase.UpdateZoneCapacity(uint(zid), p.Capacity, req.GetLoggedInUser(r))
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
	zone, err := usecase.SetZoneOpenClose(uint(zid), p.Open, req.GetLoggedInUser(r))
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

// AssignZoneOfficer rosters an officer onto a zone
func AssignZoneOfficer(w http.ResponseWriter, r *http.Request) {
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
	var body tcModel.AssignZoneOfficerRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	assignment, err := usecase.AssignOfficerToZone(uint(zid), body.OfficerID, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, assignment, "officer assigned to zone", http.StatusCreated)
}

// RemoveZoneOfficer un-rosters an officer from a zone
func RemoveZoneOfficer(w http.ResponseWriter, r *http.Request) {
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
	officerStr, err := req.GetRequestParams(r, "officer_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	oid, err := strconv.ParseUint(officerStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid officer id", http.StatusBadRequest)
		return
	}
	if err := usecase.RemoveOfficerFromZone(uint(zid), uint(oid), req.GetLoggedInUser(r)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "officer removed from zone", http.StatusOK)
}

// GetZoneOfficers lists everyone currently assigned to a zone
func GetZoneOfficers(w http.ResponseWriter, r *http.Request) {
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
	officers, err := usecase.GetZoneOfficers(uint(zid))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, officers, "zone officers retrieved", http.StatusOK)
}

// GetMyZoneAssignment returns the logged-in officer's own current zone
func GetMyZoneAssignment(w http.ResponseWriter, r *http.Request) {
	assignment, err := usecase.GetMyZoneAssignment(req.GetLoggedInUser(r).ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, assignment, "current zone assignment retrieved", http.StatusOK)
}

// GetEligibleZoneOfficers lists everyone holding the Traffic Unit role
func GetEligibleZoneOfficers(w http.ResponseWriter, r *http.Request) {
	officers, err := usecase.GetEligibleZoneOfficers()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, officers, "eligible officers retrieved", http.StatusOK)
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
	v, err := usecase.CreateVehicle(body, req.GetLoggedInUser(r))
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

// zoneIDParam reads the {zone_id} path parameter.
func zoneIDParam(w http.ResponseWriter, r *http.Request) (uint, bool) {
	zoneStr, err := req.GetRequestParams(r, "zone_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return 0, false
	}
	zid, err := strconv.ParseUint(zoneStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid zone id", http.StatusBadRequest)
		return 0, false
	}
	return uint(zid), true
}

// UpdateZoneCount: the officers on a zone say how many cars are parked there now.
func UpdateZoneCount(w http.ResponseWriter, r *http.Request) {
	zid, ok := zoneIDParam(w, r)
	if !ok {
		return
	}
	var body tcModel.ZoneCountRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	zone, err := usecase.UpdateZoneCount(zid, body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "zone count updated", http.StatusOK)
}

// MarkZoneFull marks a zone full and alerts the traffic team, the Gideons and Admin.
func MarkZoneFull(w http.ResponseWriter, r *http.Request) {
	zid, ok := zoneIDParam(w, r)
	if !ok {
		return
	}
	var body tcModel.ZoneFullRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	zone, err := usecase.MarkZoneFull(zid, body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "zone marked full", http.StatusOK)
}

// ReopenZone says a full zone has room again.
func ReopenZone(w http.ResponseWriter, r *http.Request) {
	zid, ok := zoneIDParam(w, r)
	if !ok {
		return
	}
	var body tcModel.ZoneReopenRequest
	_ = req.GetRequestBody(r, &body)
	zone, err := usecase.ReopenZone(zid, body, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "zone reopened", http.StatusOK)
}

// GetZoneHistory lists a zone's saved count / full / reopen updates.
func GetZoneHistory(w http.ResponseWriter, r *http.Request) {
	zid, ok := zoneIDParam(w, r)
	if !ok {
		return
	}
	rows, err := usecase.GetZoneHistory(zid)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, rows, "zone history retrieved", http.StatusOK)
}