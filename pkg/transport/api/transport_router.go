package api

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/transport/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
)

// Router sets up all transport routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/transport").Subrouter()

	// All transport routes require authentication
	baseRoute.Use(req.AuthMiddleware)

	// ==================== DASHBOARD ROUTES ====================
	baseRoute.HandleFunc("/dashboard/overview", GetDashboardOverviewHandler).Methods("GET")

	// ==================== PROGRAM ROUTES ====================
	programsRoute := baseRoute.PathPrefix("/programs").Subrouter()
	// Create program - requires transport lead role
	programsRoute.HandleFunc("", AuthMiddlewareTransportLead(CreateProgramHandler)).Methods("POST")
	// Get all programs
	programsRoute.HandleFunc("", GetAllProgramsHandler).Methods("GET")
	// Get program by ID
	programsRoute.HandleFunc("/{id:[0-9]+}", GetProgramHandler).Methods("GET")
	// Update program - requires transport lead role
	programsRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(UpdateProgramHandler)).Methods("PUT")
	// Update program status - requires transport lead role
	programsRoute.HandleFunc("/{id:[0-9]+}/status", AuthMiddlewareTransportLead(UpdateProgramStatusHandler)).Methods("PUT")
	// Delete program - requires transport lead role
	programsRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(DeleteProgramHandler)).Methods("DELETE")
	// Get program overview/metrics
	programsRoute.HandleFunc("/{id:[0-9]+}/overview", GetProgramOverviewHandler).Methods("GET")
	// Get routes by program
	programsRoute.HandleFunc("/{program_id:[0-9]+}/routes", GetRoutesByProgramHandler).Methods("GET")

	// ==================== ROUTE ROUTES ====================
	routesRoute := baseRoute.PathPrefix("/routes").Subrouter()
	// Create route - requires transport lead role
	routesRoute.HandleFunc("", AuthMiddlewareTransportLead(CreateRouteHandler)).Methods("POST")
	// Get all routes
	routesRoute.HandleFunc("", GetAllRoutesHandler).Methods("GET")
	// Get route by ID - coordinators can only view their assigned route
	routesRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareRouteAccess(GetRouteHandler)).Methods("GET")
	// Update route - requires transport lead role
	routesRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(UpdateRouteHandler)).Methods("PUT")
	// Update route status - requires transport lead or ops
	routesRoute.HandleFunc("/{id:[0-9]+}/status", AuthMiddlewareTransportLeadOrOps(UpdateRouteStatusHandler)).Methods("PUT")
	// Split route - requires transport lead or ops
	routesRoute.HandleFunc("/{id:[0-9]+}/split", AuthMiddlewareTransportLeadOrOps(SplitRouteHandler)).Methods("POST")
	// Delete route - requires transport lead role
	routesRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(DeleteRouteHandler)).Methods("DELETE")

	// ==================== COORDINATOR ROUTES ====================
	// Assign coordinator to route - requires transport lead role
	baseRoute.HandleFunc("/routes/{route_id:[0-9]+}/coordinators", AuthMiddlewareTransportLead(AssignCoordinatorHandler)).Methods("POST")
	// Remove coordinator from route - requires transport lead role
	baseRoute.HandleFunc("/routes/{route_id:[0-9]+}/coordinators", AuthMiddlewareTransportLead(RemoveCoordinatorHandler)).Methods("DELETE")
	// Get coordinator's assigned route - coordinator only
	baseRoute.HandleFunc("/coordinator/my-route", AuthMiddlewareCoordinator(GetCoordinatorRouteHandler)).Methods("GET")
	// Coordinator submits data - coordinator only for their route
	baseRoute.HandleFunc("/coordinator/routes/{route_id:[0-9]+}/data", AuthMiddlewareCoordinator(SubmitCoordinatorDataHandler)).Methods("POST")
	// Transport messaging
	baseRoute.HandleFunc("/messages", AuthMiddlewareRouteAccess(SubmitMessageHandler)).Methods("POST")
	baseRoute.HandleFunc("/routes/{route_id:[0-9]+}/messages", AuthMiddlewareRouteAccess(GetMessagesHandler)).Methods("GET")

	// ==================== VEHICLE ROUTES ====================
	vehiclesRoute := baseRoute.PathPrefix("/fleet/vehicles").Subrouter()
	// Create vehicle - requires transport lead role
	vehiclesRoute.HandleFunc("", AuthMiddlewareTransportLead(CreateVehicleHandler)).Methods("POST")
	// Get all vehicles
	vehiclesRoute.HandleFunc("", GetAllVehiclesHandler).Methods("GET")
	// Get vehicle by ID
	vehiclesRoute.HandleFunc("/{id:[0-9]+}", GetVehicleHandler).Methods("GET")
	// Update vehicle - requires transport lead role
	vehiclesRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(UpdateVehicleHandler)).Methods("PUT")
	// Delete vehicle - requires transport lead role
	vehiclesRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(DeleteVehicleHandler)).Methods("DELETE")
	// Get vehicle history
	vehiclesRoute.HandleFunc("/{id:[0-9]+}/history", GetVehicleHistoryHandler).Methods("GET")

	// ==================== VEHICLE ASSIGNMENT ROUTES ====================
	// Assign vehicle to route - requires transport lead role
	baseRoute.HandleFunc("/vehicle-assignments", AuthMiddlewareTransportLead(AssignVehicleHandler)).Methods("POST")
	// Get vehicle assignments by route - coordinators can only view their assigned route
	baseRoute.HandleFunc("/routes/{route_id:[0-9]+}/vehicles", AuthMiddlewareRouteAccess(GetVehicleAssignmentsByRouteHandler)).Methods("GET")
	// Update vehicle status - requires transport lead or ops role
	baseRoute.HandleFunc("/vehicle-assignments/{id:[0-9]+}/status", AuthMiddlewareTransportLeadOrOps(UpdateVehicleStatusHandler)).Methods("PUT")
	// Remove vehicle assignment - requires transport lead role
	baseRoute.HandleFunc("/vehicle-assignments/{id:[0-9]+}", AuthMiddlewareTransportLead(RemoveVehicleAssignmentHandler)).Methods("DELETE")

	// ==================== ALERT ROUTES ====================
	alertsRoute := baseRoute.PathPrefix("/alerts").Subrouter()
	// Create alert - any authenticated user
	alertsRoute.HandleFunc("", CreateAlertHandler).Methods("POST")
	// Get alerts by program
	alertsRoute.HandleFunc("/program/{program_id:[0-9]+}", GetAlertsByProgramHandler).Methods("GET")
	// Get alert by ID
	alertsRoute.HandleFunc("/{id:[0-9]+}", GetAlertHandler).Methods("GET")
	// Resolve alert - requires transport lead role
	alertsRoute.HandleFunc("/{id:[0-9]+}/resolve", AuthMiddlewareTransportLead(ResolveAlertHandler)).Methods("PUT")
	// Escalate alert - requires coordinator or dispatcher
	alertsRoute.HandleFunc("/{id:[0-9]+}/escalate", AuthMiddlewareTransportLeadOrOps(EscalateAlertHandler)).Methods("POST")
	// Get active alert count
	alertsRoute.HandleFunc("/program/{program_id:[0-9]+}/active-count", GetActiveAlertCountHandler).Methods("GET")

	// ==================== OPERATIONS LOG ROUTES ====================
	baseRoute.HandleFunc("/operations-log", GetOperationsLogsHandler).Methods("GET")

	// ==================== SHIFT ROUTES ====================
	shiftsRoute := baseRoute.PathPrefix("/shifts").Subrouter()
	// Create shift - requires transport lead role
	shiftsRoute.HandleFunc("", AuthMiddlewareTransportLead(CreateShiftHandler)).Methods("POST")
	// Get shift by ID
	shiftsRoute.HandleFunc("/{id:[0-9]+}", GetShiftHandler).Methods("GET")
	// Get shifts by program
	shiftsRoute.HandleFunc("/program/{program_id:[0-9]+}", GetShiftsByProgramHandler).Methods("GET")
	// Get my shifts
	shiftsRoute.HandleFunc("/my-shifts", GetMyShiftsHandler).Methods("GET")
	// Update shift - requires transport lead role
	shiftsRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(UpdateShiftHandler)).Methods("PUT")
	// Check-in/out - any authenticated user (with ownership check in usecase)
	shiftsRoute.HandleFunc("/{id:[0-9]+}/checkin", CheckInOutHandler).Methods("POST")
	// Delete shift - requires transport lead role
	shiftsRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(DeleteShiftHandler)).Methods("DELETE")

	// ==================== RETURN TRANSPORT ROUTES ====================
	returnRoute := baseRoute.PathPrefix("/return").Subrouter()
	// Submit return data - coordinator only
	returnRoute.HandleFunc("/routes/{route_id:[0-9]+}/data", AuthMiddlewareCoordinator(SubmitReturnDataHandler)).Methods("POST")
	// Get return status for route
	returnRoute.HandleFunc("/routes/{route_id:[0-9]+}", GetReturnStatusHandler).Methods("GET")
	// Assign return vehicle - requires transport lead role
	returnRoute.HandleFunc("/assign-vehicle", AuthMiddlewareTransportLead(AssignReturnVehicleHandler)).Methods("POST")
	// Update return vehicle status - requires transport lead or ops
	returnRoute.HandleFunc("/assignments/{id:[0-9]+}/status", AuthMiddlewareTransportLeadOrOps(UpdateReturnVehicleStatusHandler)).Methods("PUT")
}

// AuthMiddlewareTransportLead wraps a handler with transport lead authorization check
// Transport lead = has transport_lead role OR admin OR gideon
func AuthMiddlewareTransportLead(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser()
		if !isTransportLead(user) {
			req.SendSuccessResponse(w, false, nil, "Unauthorized - Transport Lead access required", http.StatusForbidden)
			return
		}
		handler(w, r)
	}
}

// AuthMiddlewareTransportLeadOrOps wraps a handler with transport lead or ops authorization check
// Transport ops = has transport_dispatcher role (for status updates only)
func AuthMiddlewareTransportLeadOrOps(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser()

		// Allow if transport lead (lead, admin, or gideon)
		if isTransportLead(user) {
			handler(w, r)
			return
		}

		// Check if user has transport_dispatcher role (for ops-level access)
		hasDispatcherRole := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_DISPATCHER {
				hasDispatcherRole = true
				break
			}
		}

		// Allow transport_dispatcher users to update statuses
		if hasDispatcherRole {
			// Check if this is a status update endpoint
			if strings.Contains(r.URL.Path, "/status") {
				handler(w, r)
				return
			}
		}

		req.SendSuccessResponse(w, false, nil, "Unauthorized - Transport Lead or Operations access required", http.StatusForbidden)
	}
}

// AuthMiddlewareCoordinator wraps a handler with coordinator authorization check
// Coordinator = has transport_coordinator role AND is assigned to the specific route (checked in handler)
// Also allows admin/gideon for testing purposes
func AuthMiddlewareCoordinator(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser()

		// Check if user has transport_coordinator role
		hasCoordinatorRole := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_COORDINATOR {
				hasCoordinatorRole = true
				break
			}
		}

		// Allow if user has transport_coordinator role OR is admin/gideon/lead
		if hasCoordinatorRole || isTransportLead(user) {
			handler(w, r)
			return
		}

		req.SendSuccessResponse(w, false, nil, "Unauthorized - Coordinator access required", http.StatusForbidden)
	}
}

// AuthMiddlewareRouteAccess wraps a handler with route-specific access control
// Coordinators can only access their assigned route, leads/admin/gideon can access all routes
func AuthMiddlewareRouteAccess(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser()

		// Allow if user is transport lead, admin, or gideon
		if isTransportLead(user) {
			handler(w, r)
			return
		}

		// Check if user has transport_coordinator role
		hasCoordinatorRole := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_COORDINATOR {
				hasCoordinatorRole = true
				break
			}
		}

		// If coordinator, verify they can access this specific route
		if hasCoordinatorRole {
			// Extract route ID from URL path
			vars := mux.Vars(r)
			routeIDStr := vars["id"]
			if routeIDStr == "" {
				routeIDStr = vars["route_id"]
			}

			if routeIDStr != "" {
				// Import strconv at the top of the file
				routeID, err := strconv.ParseUint(routeIDStr, 10, 32)
				if err != nil {
					req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
					return
				}

				// Check if this coordinator is assigned to this route
				coordinatorRoute, err := repository.GetCoordinatorByRoute(uint(routeID))
				if err != nil || coordinatorRoute == nil || coordinatorRoute.CoordinatorID != user.ID {
					req.SendSuccessResponse(w, false, nil, "Unauthorized - You can only access your assigned route", http.StatusForbidden)
					return
				}
			}
		}

		// Allow transport_dispatcher to view routes (read-only)
		hasDispatcherRole := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_DISPATCHER {
				hasDispatcherRole = true
				break
			}
		}

		if hasCoordinatorRole || hasDispatcherRole {
			handler(w, r)
			return
		}

		req.SendSuccessResponse(w, false, nil, "Unauthorized - Transport access required", http.StatusForbidden)
	}
}

// isTransportLead checks if user has transport lead role (transport_lead + admin + gideon)
func isTransportLead(user userModel.Users) bool {
	for _, role := range user.Roles {
		if role.Role != nil {
			if role.Role.Name == userModel.ROLE_TRANSPORT_LEAD ||
				role.Role.Name == userModel.ROLE_ADMIN ||
				role.Role.Name == userModel.ROLE_GIDEON {
				return true
			}
		}
	}
	return false
}
