package api

import (
	"fmt"
	"log"
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/transport/model"
	"github.com/ksf-service/pkg/transport/usecase"
	req "github.com/ksf-service/utils/http"
)

// ==================== PROGRAM HANDLERS ====================

// CreateProgramHandler creates a new transport program
func CreateProgramHandler(w http.ResponseWriter, r *http.Request) {
	var request model.TransportProgramRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	program, err := usecase.CreateProgram(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, program, "Program created successfully", http.StatusCreated)
}

// GetProgramCreatableOperationsHandler lists the operations the caller may
// create a transport program for — feeds the Create Program screen's
// operation picker.
func GetProgramCreatableOperationsHandler(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	ops, err := usecase.GetProgramCreatableOperations(user)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, ops, "Operations retrieved", http.StatusOK)
}

// GetEligibleCoordinatorsHandler lists who is currently rostered as
// transport_coordinator on the given operation — feeds the "assign
// coordinator to a route" picker.
func GetEligibleCoordinatorsHandler(w http.ResponseWriter, r *http.Request) {
	operationId, err := strconv.ParseUint(mux.Vars(r)["operation_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid operation id", http.StatusBadRequest)
		return
	}
	users, err := usecase.GetEligibleCoordinators(uint(operationId))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, users, "Eligible coordinators retrieved", http.StatusOK)
}

// GetEligibleConductorsHandler lists who is currently rostered as
// transport_conductor on the given operation — feeds the "assign conductor
// to a vehicle" picker.
func GetEligibleConductorsHandler(w http.ResponseWriter, r *http.Request) {
	operationId, err := strconv.ParseUint(mux.Vars(r)["operation_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid operation id", http.StatusBadRequest)
		return
	}
	users, err := usecase.GetEligibleConductors(uint(operationId))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, users, "Eligible conductors retrieved", http.StatusOK)
}

// GetProgramHandler retrieves a program by ID
func GetProgramHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	program, err := usecase.GetProgram(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, program, "Program retrieved successfully", http.StatusOK)
}

// GetAllProgramsHandler retrieves all programs
func GetAllProgramsHandler(w http.ResponseWriter, r *http.Request) {
	status := req.GetRequestQueryItem(r, "status")

	page := 1
	limit := 20

	if pageStr := req.GetRequestQueryItem(r, "page"); pageStr != "" {
		if p, err := strconv.Atoi(pageStr); err == nil && p > 0 {
			page = p
		}
	}

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	programs, total, err := usecase.GetAllPrograms(status, page, limit)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	metadata := map[string]interface{}{
		"total": total,
		"page":  page,
		"limit": limit,
	}
	req.SendSuccessResponseWithMetadata(w, true, programs, "Programs retrieved successfully", http.StatusOK, metadata)
}

// UpdateProgramHandler updates a program
func UpdateProgramHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	var request model.TransportProgramRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	program, err := usecase.UpdateProgram(uint(id), request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, program, "Program updated successfully", http.StatusOK)
}

// UpdateProgramStatusHandler updates program status
func UpdateProgramStatusHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	var request model.UpdateProgramStatusRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	if err := request.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.UpdateProgramStatus(uint(id), request.Status, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Program status updated successfully", http.StatusOK)
}

// DeleteProgramHandler deletes a program
func DeleteProgramHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.DeleteProgram(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Program deleted successfully", http.StatusOK)
}

// ==================== ROUTE HANDLERS ====================

// CreateRouteHandler creates a new route
func CreateRouteHandler(w http.ResponseWriter, r *http.Request) {
	var request model.TransportRouteRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	route, err := usecase.CreateRoute(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, route, "Route created successfully", http.StatusCreated)
}

// GetRouteHandler retrieves a route by ID
func GetRouteHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	route, err := usecase.GetRoute(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, route, "Route retrieved successfully", http.StatusOK)
}

// GetRoutesByProgramHandler retrieves routes for a program
func GetRoutesByProgramHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	programID, err := strconv.ParseUint(vars["program_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	routes, err := usecase.GetRoutesByProgram(uint(programID))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, routes, "Routes retrieved successfully", http.StatusOK)
}

// GetAllRoutesHandler retrieves all routes
func GetAllRoutesHandler(w http.ResponseWriter, r *http.Request) {
	page := 1
	limit := 20

	if pageStr := req.GetRequestQueryItem(r, "page"); pageStr != "" {
		if p, err := strconv.Atoi(pageStr); err == nil && p > 0 {
			page = p
		}
	}

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	routes, total, err := usecase.GetAllRoutes(page, limit)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	metadata := map[string]interface{}{
		"total": total,
		"page":  page,
		"limit": limit,
	}
	req.SendSuccessResponseWithMetadata(w, true, routes, "Routes retrieved successfully", http.StatusOK, metadata)
}

// UpdateRouteHandler updates a route
func UpdateRouteHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	var request model.TransportRouteRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	route, err := usecase.UpdateRoute(uint(id), request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, route, "Route updated successfully", http.StatusOK)
}

// UpdateRouteStatusHandler updates route status
func UpdateRouteStatusHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	var request model.UpdateRouteStatusRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	if err := request.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.UpdateRouteStatus(uint(id), model.RouteStatus(request.Status), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Route status updated successfully", http.StatusOK)
}

// PauseRouteHandler handles pausing an in-progress route
func PauseRouteHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	var request model.PauseRouteRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	if err := request.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.PauseRoute(uint(id), request.Reason, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Route paused", http.StatusOK)
}

// ResumeRouteHandler handles resuming a paused route
func ResumeRouteHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.ResumeRoute(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Route resumed", http.StatusOK)
}

// DeleteRouteHandler deletes a route
func DeleteRouteHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.DeleteRoute(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Route deleted successfully", http.StatusOK)
}

// ==================== COORDINATOR HANDLERS ====================

// AssignCoordinatorHandler assigns a coordinator to a route
func AssignCoordinatorHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	routeID, err := strconv.ParseUint(vars["route_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	var request struct {
		CoordinatorID uint `json:"coordinator_id"`
	}
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.AssignCoordinator(uint(routeID), request.CoordinatorID, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Coordinator assigned successfully", http.StatusOK)
}

// RemoveCoordinatorHandler removes a coordinator from a route
func RemoveCoordinatorHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	routeID, err := strconv.ParseUint(vars["route_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.RemoveCoordinator(uint(routeID), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Coordinator removed successfully", http.StatusOK)
}

// GetCoordinatorRouteHandler gets the route for the logged-in coordinator
func GetCoordinatorRouteHandler(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)

	view, err := usecase.GetCoordinatorRoute(user.ID)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	if view == nil {
		req.SendSuccessResponse(w, false, nil, "No route assigned to you", http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, view, "Coordinator route retrieved successfully", http.StatusOK)
}

// SubmitCoordinatorDataHandler allows coordinator to submit field data
func SubmitCoordinatorDataHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	routeID, err := strconv.ParseUint(vars["route_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	var request model.CoordinatorSubmissionRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.SubmitCoordinatorData(uint(routeID), request, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Data submitted successfully", http.StatusOK)
}

// ==================== VEHICLE HANDLERS ====================

// CreateVehicleHandler creates a new vehicle
func CreateVehicleHandler(w http.ResponseWriter, r *http.Request) {
	var request model.TransportVehicleRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	vehicle, err := usecase.CreateVehicle(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "Vehicle created successfully", http.StatusCreated)
}

// GetVehicleHandler retrieves a vehicle by ID
func GetVehicleHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	vehicle, err := usecase.GetVehicle(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "Vehicle retrieved successfully", http.StatusOK)
}

// GetAllVehiclesHandler retrieves all vehicles
func GetAllVehiclesHandler(w http.ResponseWriter, r *http.Request) {
	page := 1
	limit := 20

	if pageStr := req.GetRequestQueryItem(r, "page"); pageStr != "" {
		if p, err := strconv.Atoi(pageStr); err == nil && p > 0 {
			page = p
		}
	}

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	var isActive *bool
	if activeStr := req.GetRequestQueryItem(r, "is_active"); activeStr != "" {
		active := activeStr == "true"
		isActive = &active
	}

	vehicles, total, err := usecase.GetAllVehicles(page, limit, isActive)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	metadata := map[string]interface{}{
		"total": total,
		"page":  page,
		"limit": limit,
	}
	req.SendSuccessResponseWithMetadata(w, true, vehicles, "Vehicles retrieved successfully", http.StatusOK, metadata)
}

// UpdateVehicleHandler updates a vehicle
func UpdateVehicleHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	var request model.TransportVehicleRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	vehicle, err := usecase.UpdateVehicle(uint(id), request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicle, "Vehicle updated successfully", http.StatusOK)
}

// DeleteVehicleHandler deletes a vehicle
func DeleteVehicleHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.DeleteVehicle(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Vehicle deleted successfully", http.StatusOK)
}

// GetVehicleHistoryHandler retrieves vehicle assignment history
func GetVehicleHistoryHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid vehicle ID", http.StatusBadRequest)
		return
	}

	history, err := usecase.GetVehicleHistory(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, history, "Vehicle history retrieved successfully", http.StatusOK)
}

// ==================== VEHICLE ASSIGNMENT HANDLERS ====================

// AssignVehicleHandler assigns a vehicle to a route
func AssignVehicleHandler(w http.ResponseWriter, r *http.Request) {
	var request model.VehicleAssignmentRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	assignment, err := usecase.AssignVehicleToRoute(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, assignment, "Vehicle assigned successfully", http.StatusCreated)
}

// UpdateVehicleStatusHandler updates vehicle movement status
func UpdateVehicleStatusHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid assignment ID", http.StatusBadRequest)
		return
	}

	var request model.UpdateVehicleStatusRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	if err := request.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.UpdateVehicleStatus(uint(id), request, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Vehicle status updated successfully", http.StatusOK)
}

// RemoveVehicleAssignmentHandler removes a vehicle assignment
func RemoveVehicleAssignmentHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid assignment ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.RemoveVehicleFromRoute(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Vehicle assignment removed successfully", http.StatusOK)
}

// GetVehicleAssignmentsByRouteHandler gets vehicle assignments for a route
func GetVehicleAssignmentsByRouteHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	routeID, err := strconv.ParseUint(vars["route_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	isReturnTrip := req.GetRequestQueryItem(r, "is_return") == "true"

	assignments, err := usecase.GetVehicleAssignmentsByRoute(uint(routeID), isReturnTrip)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, assignments, "Vehicle assignments retrieved successfully", http.StatusOK)
}

// GetVehicleAssignmentsByProgramHandler retrieves every vehicle assignment
// across every route in a program
func GetVehicleAssignmentsByProgramHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	programID, err := strconv.ParseUint(vars["program_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	assignments, err := usecase.GetVehicleAssignmentsByProgram(uint(programID))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, assignments, "Vehicle assignments retrieved successfully", http.StatusOK)
}

// ==================== ALERT HANDLERS ====================

// CreateAlertHandler creates a new alert
func CreateAlertHandler(w http.ResponseWriter, r *http.Request) {
	var request model.CreateAlertRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	alert, err := usecase.CreateAlert(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, alert, "Alert created successfully", http.StatusCreated)
}

// GetAlertHandler retrieves an alert by ID
func GetAlertHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid alert ID", http.StatusBadRequest)
		return
	}

	alert, err := usecase.GetAlert(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, alert, "Alert retrieved successfully", http.StatusOK)
}

// GetAlertsByProgramHandler retrieves alerts for a program
func GetAlertsByProgramHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	programID, err := strconv.ParseUint(vars["program_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	isResolvedStr := req.GetRequestQueryItem(r, "is_resolved")
	var isResolved *bool
	if isResolvedStr != "" {
		resolved := isResolvedStr == "true"
		isResolved = &resolved
	}

	severity := req.GetRequestQueryItem(r, "severity")

	page := 1
	limit := 20

	if pageStr := req.GetRequestQueryItem(r, "page"); pageStr != "" {
		if p, err := strconv.Atoi(pageStr); err == nil && p > 0 {
			page = p
		}
	}

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	alerts, total, err := usecase.GetAlertsByProgram(uint(programID), isResolved, severity, page, limit)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	metadata := map[string]interface{}{
		"total": total,
		"page":  page,
		"limit": limit,
	}
	req.SendSuccessResponseWithMetadata(w, true, alerts, "Alerts retrieved successfully", http.StatusOK, metadata)
}

// ResolveAlertHandler resolves an alert
func ResolveAlertHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid alert ID", http.StatusBadRequest)
		return
	}

	var request model.ResolveAlertRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	if err := request.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.ResolveAlert(uint(id), request, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Alert resolved successfully", http.StatusOK)
}

// MarkAlertInProgressHandler marks an alert as in progress
func MarkAlertInProgressHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid alert ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.MarkAlertInProgress(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Alert marked in progress", http.StatusOK)
}

// EscalateAlertHandler handles alert escalation
func EscalateAlertHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid alert ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.EscalateAlert(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Alert escalated successfully", http.StatusOK)
}

// SubmitMessageHandler handles sending transport messages
func SubmitMessageHandler(w http.ResponseWriter, r *http.Request) {
	var request model.TransportMessageRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	message, err := usecase.SubmitMessage(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, message, "Message sent successfully", http.StatusCreated)
}

// GetMessagesHandler retrieves messages for a route
func GetMessagesHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	routeID, err := strconv.ParseUint(vars["route_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	limit := 50
	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	messages, err := usecase.GetMessages(uint(routeID), limit)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, messages, "Messages retrieved successfully", http.StatusOK)
}

// GetActiveAlertCountHandler gets count of active alerts for a program
func GetActiveAlertCountHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	programID, err := strconv.ParseUint(vars["program_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	count, err := usecase.GetActiveAlertCount(uint(programID))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, map[string]int64{"active_alert_count": count}, "Active alert count retrieved", http.StatusOK)
}

// ==================== OPERATIONS LOG HANDLERS ====================

// GetOperationsLogsHandler retrieves operation logs
func GetOperationsLogsHandler(w http.ResponseWriter, r *http.Request) {
	entityType := req.GetRequestQueryItem(r, "entity_type")

	entityID := uint(0)
	if entityIDStr := req.GetRequestQueryItem(r, "entity_id"); entityIDStr != "" {
		if id, err := strconv.ParseUint(entityIDStr, 10, 32); err == nil {
			entityID = uint(id)
		}
	}

	page := 1
	limit := 50

	if pageStr := req.GetRequestQueryItem(r, "page"); pageStr != "" {
		if p, err := strconv.Atoi(pageStr); err == nil && p > 0 {
			page = p
		}
	}

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	logs, total, err := usecase.GetOperationsLogs(entityType, entityID, page, limit)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	metadata := map[string]interface{}{
		"total": total,
		"page":  page,
		"limit": limit,
	}
	req.SendSuccessResponseWithMetadata(w, true, logs, "Operations logs retrieved successfully", http.StatusOK, metadata)
}

// ==================== SHIFT HANDLERS ====================

// CreateShiftHandler creates a new shift
func CreateShiftHandler(w http.ResponseWriter, r *http.Request) {
	var request model.TransportShiftRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	shift, err := usecase.CreateShift(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, shift, "Shift created successfully", http.StatusCreated)
}

// GetShiftHandler retrieves a shift by ID
func GetShiftHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid shift ID", http.StatusBadRequest)
		return
	}

	shift, err := usecase.GetShift(uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, shift, "Shift retrieved successfully", http.StatusOK)
}

// GetShiftsByProgramHandler retrieves shifts for a program
func GetShiftsByProgramHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	programID, err := strconv.ParseUint(vars["program_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	page := 1
	limit := 20

	if pageStr := req.GetRequestQueryItem(r, "page"); pageStr != "" {
		if p, err := strconv.Atoi(pageStr); err == nil && p > 0 {
			page = p
		}
	}

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	shifts, total, err := usecase.GetShiftsByProgram(uint(programID), page, limit)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	metadata := map[string]interface{}{
		"total": total,
		"page":  page,
		"limit": limit,
	}
	req.SendSuccessResponseWithMetadata(w, true, shifts, "Shifts retrieved successfully", http.StatusOK, metadata)
}

// GetMyShiftsHandler retrieves shifts for the logged-in user
func GetMyShiftsHandler(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)

	page := 1
	limit := 20

	if pageStr := req.GetRequestQueryItem(r, "page"); pageStr != "" {
		if p, err := strconv.Atoi(pageStr); err == nil && p > 0 {
			page = p
		}
	}

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	shifts, total, err := usecase.GetShiftsByUser(user.ID, page, limit)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	metadata := map[string]interface{}{
		"total": total,
		"page":  page,
		"limit": limit,
	}
	req.SendSuccessResponseWithMetadata(w, true, shifts, "My shifts retrieved successfully", http.StatusOK, metadata)
}

// UpdateShiftHandler updates a shift
func UpdateShiftHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid shift ID", http.StatusBadRequest)
		return
	}

	var request model.UpdateShiftRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	shift, err := usecase.UpdateShift(uint(id), request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, shift, "Shift updated successfully", http.StatusOK)
}

// CheckInOutHandler handles check-in/check-out
func CheckInOutHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid shift ID", http.StatusBadRequest)
		return
	}

	var request model.CheckInOutRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	if err := request.Validate(); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.CheckInOut(uint(id), request, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	action := "checked in"
	if request.Action == "check_out" {
		action = "checked out"
	}
	req.SendSuccessResponse(w, true, nil, fmt.Sprintf("Successfully %s", action), http.StatusOK)
}

// CreateShiftHandoverHandler leaves a handover note on an outgoing shift
func CreateShiftHandoverHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	shiftID, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid shift ID", http.StatusBadRequest)
		return
	}

	var request model.CreateShiftHandoverRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	handover, err := usecase.CreateShiftHandover(uint(shiftID), request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, handover, "Handover left", http.StatusCreated)
}

// GetShiftHandoversByProgramHandler retrieves every handover for a program
func GetShiftHandoversByProgramHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	programID, err := strconv.ParseUint(vars["program_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	handovers, err := usecase.GetShiftHandoversByProgram(uint(programID))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, handovers, "Handovers retrieved successfully", http.StatusOK)
}

// GetMyIncomingHandoversHandler retrieves handovers addressed to the logged-in user
func GetMyIncomingHandoversHandler(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	onlyPending := req.GetRequestQueryItem(r, "pending") == "true"

	handovers, err := usecase.GetMyIncomingHandovers(user.ID, onlyPending)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, handovers, "Handovers retrieved successfully", http.StatusOK)
}

// AcknowledgeShiftHandoverHandler marks a handover as read
func AcknowledgeShiftHandoverHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid handover ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.AcknowledgeShiftHandover(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Handover acknowledged", http.StatusOK)
}

// DeleteShiftHandler deletes a shift
func DeleteShiftHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid shift ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.DeleteShift(uint(id), user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Shift deleted successfully", http.StatusOK)
}

// ==================== RETURN TRANSPORT HANDLERS ====================

// SubmitReturnDataHandler submits return data for a route
func SubmitReturnDataHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	routeID, err := strconv.ParseUint(vars["route_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	var request model.CoordinatorReturnSubmissionRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	// Convert to the usecase request format
	reqData := model.ReturnDataRequest{
		RouteID:             int(routeID),
		ReturnExpectedCount: request.ReturnExpectedCount,
		ExtraRidersCount:    request.ExtraRidersCount,
		Notes:               request.Notes,
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.SubmitReturnData(reqData, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Return data submitted successfully", http.StatusOK)
}

// GetReturnStatusHandler gets the return transport status for a route
func GetReturnStatusHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	routeID, err := strconv.ParseUint(vars["route_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	status, err := usecase.GetReturnStatus(uint(routeID))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	if status == nil {
		req.SendSuccessResponse(w, false, nil, "No return data available for this route", http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, status, "Return status retrieved successfully", http.StatusOK)
}

// AssignReturnVehicleHandler assigns a vehicle for return transport
func AssignReturnVehicleHandler(w http.ResponseWriter, r *http.Request) {
	var request model.AssignReturnVehicleRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	assignment, err := usecase.AssignReturnVehicle(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, assignment, "Return vehicle assigned successfully", http.StatusCreated)
}

// UpdateReturnVehicleStatusHandler updates return vehicle status
func UpdateReturnVehicleStatusHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid assignment ID", http.StatusBadRequest)
		return
	}

	var request struct {
		Status string `json:"status"`
	}
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.UpdateReturnVehicleStatus(uint(id), request.Status, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Return vehicle status updated successfully", http.StatusOK)
}

// ==================== VEHICLE REQUEST HANDLERS ====================

// CreateVehicleRequestHandler allows a coordinator to request vehicles for their route
func CreateVehicleRequestHandler(w http.ResponseWriter, r *http.Request) {
	var request model.CreateVehicleRequestRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	vehicleRequest, err := usecase.CreateVehicleRequest(request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, vehicleRequest, "Vehicle request submitted successfully", http.StatusCreated)
}

// GetPendingVehicleRequestsHandler retrieves all pending vehicle requests for dispatchers
func GetPendingVehicleRequestsHandler(w http.ResponseWriter, r *http.Request) {
	requests, err := usecase.GetPendingVehicleRequests()
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, requests, "Pending vehicle requests retrieved successfully", http.StatusOK)
}

// GetVehicleRequestsByRouteHandler retrieves vehicle requests for a route
func GetVehicleRequestsByRouteHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	routeID, err := strconv.ParseUint(vars["route_id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
		return
	}

	requests, err := usecase.GetVehicleRequestsByRoute(uint(routeID))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, requests, "Vehicle requests retrieved successfully", http.StatusOK)
}

// FulfillVehicleRequestHandler allows a dispatcher to fulfill a coordinator's vehicle request
func FulfillVehicleRequestHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request ID", http.StatusBadRequest)
		return
	}

	var request model.FulfillVehicleRequestRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	fulfilled, err := usecase.FulfillVehicleRequest(uint(id), request, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, fulfilled, "Vehicle request fulfilled successfully", http.StatusOK)
}

// ==================== CONDUCTOR HANDLERS ====================

// AssignConductorHandler assigns a conductor to a vehicle assignment
func AssignConductorHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid assignment ID", http.StatusBadRequest)
		return
	}

	var request model.AssignConductorRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.AssignConductor(uint(id), request, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Conductor assigned successfully", http.StatusOK)
}

// SubmitConductorReportHandler allows a conductor to report movement status and headcount
func SubmitConductorReportHandler(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := strconv.ParseUint(vars["id"], 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid assignment ID", http.StatusBadRequest)
		return
	}

	var request model.ConductorReportRequest
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.SubmitConductorReport(uint(id), request, user); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Report submitted successfully", http.StatusOK)
}

// GetMyConductorAssignmentsHandler retrieves the logged-in conductor's vehicle assignments
func GetMyConductorAssignmentsHandler(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)

	assignments, err := usecase.GetMyConductorAssignments(user.ID)
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, assignments, "Conductor assignments retrieved successfully", http.StatusOK)
}

// GetDashboardOverviewHandler gets the dashboard overview
func GetDashboardOverviewHandler(w http.ResponseWriter, r *http.Request) {
	programIDStr := req.GetRequestQueryItem(r, "program_id")
	if programIDStr == "" {
		req.SendSuccessResponse(w, false, nil, "Program ID is required", http.StatusBadRequest)
		return
	}

	programID, err := strconv.ParseUint(programIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid program ID", http.StatusBadRequest)
		return
	}

	metrics, err := usecase.GetProgramOverview(uint(programID))
	if err != nil {
		// G7f: was returning the raw internal error text straight to the
		// caller - logged server-side now, caller gets a safe, generic
		// message instead.
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, metrics, "Dashboard overview retrieved successfully", http.StatusOK)
}
