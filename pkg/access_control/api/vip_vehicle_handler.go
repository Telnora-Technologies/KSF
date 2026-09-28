package api

import (
	"net/http"
	"strconv"

	acModel "github.com/ksf-service/pkg/access_control/model"
	"github.com/ksf-service/pkg/access_control/usecase"
	req "github.com/ksf-service/utils/http"
)

// CreateVIPVehicle creates a new VIP vehicle
func CreateVIPVehicle(w http.ResponseWriter, r *http.Request) {
	var body acModel.VIPVehicleRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	registrar := req.GetLoggedInUser(r)
	vehicle, err := usecase.CreateVIPVehicle(body, registrar)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "VIP vehicle registered successfully", http.StatusCreated)
}

// GetAllVIPVehicles retrieves all VIP vehicles
func GetAllVIPVehicles(w http.ResponseWriter, r *http.Request) {
	status := req.GetRequestQueryItem(r, "status")
	vehicles, err := usecase.GetAllVIPVehicles(status)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicles, "VIP vehicles retrieved successfully", http.StatusOK)
}

// GetVIPVehicleByID retrieves a VIP vehicle by ID
func GetVIPVehicleByID(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	vehicle, err := usecase.GetVIPVehicleByID(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "VIP vehicle retrieved successfully", http.StatusOK)
}

// GetVIPVehicleByPlate retrieves a VIP vehicle by plate number
func GetVIPVehicleByPlate(w http.ResponseWriter, r *http.Request) {
	plateNumber, err := req.GetRequestParams(r, "plate_number")
	if err != nil || plateNumber == "" {
		req.SendSuccessResponse(w, false, nil, "Plate number is required", http.StatusBadRequest)
		return
	}

	vehicle, err := usecase.GetVIPVehicleByPlate(plateNumber)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "VIP vehicle retrieved successfully", http.StatusOK)
}

// GetVIPVehicleByVipMemberID retrieves the vehicle linked to a VIP, if any
func GetVIPVehicleByVipMemberID(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "member_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid VIP member ID", http.StatusBadRequest)
		return
	}

	vehicle, err := usecase.GetVIPVehicleByVipMemberID(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "no vehicle is linked to this VIP", http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "VIP vehicle retrieved successfully", http.StatusOK)
}

// GetVehiclesOnPremises retrieves all vehicles currently on premises
func GetVehiclesOnPremises(w http.ResponseWriter, r *http.Request) {
	vehicles, err := usecase.GetVehiclesOnPremises()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicles, "Vehicles on premises retrieved successfully", http.StatusOK)
}

// UpdateVIPVehicle updates a VIP vehicle
func UpdateVIPVehicle(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	var body acModel.VIPVehicleRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if err := body.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	updater := req.GetLoggedInUser(r)
	vehicle, err := usecase.UpdateVIPVehicle(uint(id), body, updater)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "VIP vehicle updated successfully", http.StatusOK)
}

// MarkVehicleEntry marks a vehicle as arrived/entered
func MarkVehicleEntry(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	var body acModel.MarkEntryRequest
	req.GetRequestBody(r, &body) // Optional body

	recorder := req.GetLoggedInUser(r)
	activity, err := usecase.MarkVehicleEntry(uint(id), body, recorder)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activity, "Vehicle entry recorded successfully", http.StatusOK)
}

// MarkVehicleExit marks a vehicle as exited
func MarkVehicleExit(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	var body acModel.MarkExitRequest
	req.GetRequestBody(r, &body) // Optional body

	recorder := req.GetLoggedInUser(r)
	activity, err := usecase.MarkVehicleExit(uint(id), body, recorder)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activity, "Vehicle exit recorded successfully", http.StatusOK)
}

// BlockVIPVehicle blocks/blacklists a vehicle
func BlockVIPVehicle(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	var body struct {
		Reason string `json:"reason"`
	}
	req.GetRequestBody(r, &body)

	blocker := req.GetLoggedInUser(r)
	vehicle, err := usecase.BlockVIPVehicle(uint(id), blocker, body.Reason)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "Vehicle blocked successfully", http.StatusOK)
}

// UnblockVIPVehicle unblocks a vehicle
func UnblockVIPVehicle(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	unblocker := req.GetLoggedInUser(r)
	vehicle, err := usecase.UnblockVIPVehicle(uint(id), unblocker)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "Vehicle unblocked successfully", http.StatusOK)
}

// GetVehicleActivities retrieves vehicle activity history
func GetVehicleActivities(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	activities, err := usecase.GetVehicleActivities(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, activities, "Vehicle activities retrieved successfully", http.StatusOK)
}

// DeleteVIPVehicle soft deletes a vehicle
func DeleteVIPVehicle(w http.ResponseWriter, r *http.Request) {
	idStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	id, err := strconv.ParseUint(idStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	deleter := req.GetLoggedInUser(r)
	if err := usecase.DeleteVIPVehicle(uint(id), deleter); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Vehicle deactivated successfully", http.StatusOK)
}

// SearchVIPVehicles searches vehicles by plate number, owner name, or tags
func SearchVIPVehicles(w http.ResponseWriter, r *http.Request) {
	query := req.GetRequestQueryItem(r, "q")
	if query == "" {
		req.SendSuccessResponse(w, false, nil, "Search query is required", http.StatusBadRequest)
		return
	}

	vehicles, err := usecase.SearchVIPVehicles(query)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicles, "Search results retrieved successfully", http.StatusOK)
}
