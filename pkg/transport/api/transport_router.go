package api

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/transport/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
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
	// Operations the caller may create a program for — feeds the Create
	// Program screen's operation picker
	programsRoute.HandleFunc("/creatable-operations", GetProgramCreatableOperationsHandler).Methods("GET")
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
	// Pause / resume route - requires transport lead role
	routesRoute.HandleFunc("/{id:[0-9]+}/pause", AuthMiddlewareTransportLead(PauseRouteHandler)).Methods("POST")
	routesRoute.HandleFunc("/{id:[0-9]+}/resume", AuthMiddlewareTransportLead(ResumeRouteHandler)).Methods("POST")
	// Delete route - requires transport lead role
	routesRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(DeleteRouteHandler)).Methods("DELETE")

	// ==================== COORDINATOR ROUTES ====================
	// Who is rostered as transport_coordinator / transport_conductor on an
	// operation — feeds the "assign coordinator"/"assign conductor" pickers,
	// scoped to that operation instead of showing everyone in the system.
	baseRoute.HandleFunc("/operations/{operation_id:[0-9]+}/eligible-coordinators", GetEligibleCoordinatorsHandler).Methods("GET")
	baseRoute.HandleFunc("/operations/{operation_id:[0-9]+}/eligible-conductors", GetEligibleConductorsHandler).Methods("GET")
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
	// Get every vehicle assignment across a program's routes - the real
	// vehicle-to-route mapping for fleet-wide views. Fleet Overview/Vehicle
	// Detail are lead/dispatcher/coordinator screens, not a per-route view,
	// so this is gated the same as the coordinator-facing endpoints above
	// rather than left open to any authenticated transport user.
	baseRoute.HandleFunc("/programs/{program_id:[0-9]+}/vehicle-assignments", AuthMiddlewareCoordinatorOrDispatcher(GetVehicleAssignmentsByProgramHandler)).Methods("GET")
	// Update vehicle status - requires transport lead or ops role
	baseRoute.HandleFunc("/vehicle-assignments/{id:[0-9]+}/status", AuthMiddlewareTransportLeadOrOps(UpdateVehicleStatusHandler)).Methods("PUT")
	// Remove vehicle assignment - requires transport lead role
	baseRoute.HandleFunc("/vehicle-assignments/{id:[0-9]+}", AuthMiddlewareTransportLead(RemoveVehicleAssignmentHandler)).Methods("DELETE")
	// Assign a conductor to a vehicle assignment - the route's coordinator or lead
	baseRoute.HandleFunc("/vehicle-assignments/{id:[0-9]+}/conductor", AuthMiddlewareCoordinator(AssignConductorHandler)).Methods("POST")

	// ==================== VEHICLE REQUEST ROUTES (Coordinator <-> Dispatcher) ====================
	// Coordinator requests vehicles for their route
	baseRoute.HandleFunc("/vehicle-requests", AuthMiddlewareCoordinator(CreateVehicleRequestHandler)).Methods("POST")
	// Dispatcher views all pending requests across routes
	baseRoute.HandleFunc("/vehicle-requests/pending", AuthMiddlewareDispatcher(GetPendingVehicleRequestsHandler)).Methods("GET")
	// View requests for a specific route
	baseRoute.HandleFunc("/routes/{route_id:[0-9]+}/vehicle-requests", AuthMiddlewareRouteAccess(GetVehicleRequestsByRouteHandler)).Methods("GET")
	// Dispatcher fulfills a request by sending specific vehicles
	baseRoute.HandleFunc("/vehicle-requests/{id:[0-9]+}/fulfill", AuthMiddlewareDispatcher(FulfillVehicleRequestHandler)).Methods("POST")

	// ==================== CONDUCTOR ROUTES ====================
	// Conductor submits a movement status + headcount report for their vehicle
	baseRoute.HandleFunc("/vehicle-assignments/{id:[0-9]+}/conductor-report", AuthMiddlewareConductor(SubmitConductorReportHandler)).Methods("POST")
	// Conductor views their own active vehicle assignments
	baseRoute.HandleFunc("/conductor/my-assignments", AuthMiddlewareConductor(GetMyConductorAssignmentsHandler)).Methods("GET")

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
	// Mark alert in progress - the dispatcher dashboard's own action, distinct
	// from resolving it
	alertsRoute.HandleFunc("/{id:[0-9]+}/in-progress", AuthMiddlewareDispatcher(MarkAlertInProgressHandler)).Methods("POST")
	// Escalate alert - requires coordinator or dispatcher
	alertsRoute.HandleFunc("/{id:[0-9]+}/escalate", AuthMiddlewareCoordinatorOrDispatcher(EscalateAlertHandler)).Methods("POST")
	// Get active alert count
	alertsRoute.HandleFunc("/program/{program_id:[0-9]+}/active-count", GetActiveAlertCountHandler).Methods("GET")

	// ==================== OPERATIONS LOG ROUTES ====================
	// Was reachable by any authenticated user (baseRoute's plain
	// AuthMiddleware) despite the frontend only ever showing this screen to
	// Transport Lead/Dispatcher/Admin/Gideon — the backend never enforced
	// that restriction itself. AuthMiddlewareDispatcher already grants
	// exactly that set (Lead/Admin/Gideon, or Dispatcher).
	baseRoute.HandleFunc("/operations-log", AuthMiddlewareDispatcher(GetOperationsLogsHandler)).Methods("GET")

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

	// ==================== SHIFT HANDOVER ROUTES ====================
	// Leave a handover note on a shift - any authenticated user (ownership
	// checked in usecase: only the shift's own owner, or a lead/admin)
	shiftsRoute.HandleFunc("/{id:[0-9]+}/handover", CreateShiftHandoverHandler).Methods("POST")
	// Overview for a program - the lead/dispatcher command view
	handoversRoute := baseRoute.PathPrefix("/shift-handovers").Subrouter()
	handoversRoute.HandleFunc("/program/{program_id:[0-9]+}", GetShiftHandoversByProgramHandler).Methods("GET")
	// Handovers addressed to the logged-in user - ?pending=true to filter to unread
	handoversRoute.HandleFunc("/my-incoming", GetMyIncomingHandoversHandler).Methods("GET")
	// Acknowledge a handover - any authenticated user (ownership checked in usecase)
	handoversRoute.HandleFunc("/{id:[0-9]+}/acknowledge", AcknowledgeShiftHandoverHandler).Methods("POST")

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
		user := req.GetLoggedInUser(r)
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
		user := req.GetLoggedInUser(r)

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
		user := req.GetLoggedInUser(r)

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
// Coordinators and conductors can only access their assigned route, dispatchers can
// access any route (they move vehicles between routes), leads/admin/gideon can access all routes
func AuthMiddlewareRouteAccess(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser(r)

		// Allow if user is transport lead, admin, or gideon
		if isTransportLead(user) {
			handler(w, r)
			return
		}

		// Allow transport_dispatcher to access any route (read/write across routes)
		hasDispatcherRole := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_DISPATCHER {
				hasDispatcherRole = true
				break
			}
		}
		if hasDispatcherRole {
			handler(w, r)
			return
		}

		vars := mux.Vars(r)
		routeIDStr := vars["id"]
		if routeIDStr == "" {
			routeIDStr = vars["route_id"]
		}

		var routeID uint
		if routeIDStr != "" {
			parsed, err := strconv.ParseUint(routeIDStr, 10, 32)
			if err != nil {
				req.SendSuccessResponse(w, false, nil, "Invalid route ID", http.StatusBadRequest)
				return
			}
			routeID = uint(parsed)
		} else if r.Method == http.MethodPost || r.Method == http.MethodPut || r.Method == http.MethodPatch {
			// Some routes under this middleware (e.g. POST /messages) carry the
			// route ID in the JSON body instead of the URL — peek it here so
			// coordinators/conductors still get scoped to their own route, then
			// restore the body so the handler can still decode it normally.
			if bodyBytes, err := io.ReadAll(r.Body); err == nil {
				r.Body = io.NopCloser(bytes.NewBuffer(bodyBytes))
				var payload struct {
					RouteID uint `json:"route_id"`
				}
				if json.Unmarshal(bodyBytes, &payload) == nil {
					routeID = payload.RouteID
				}
			}
		}

		// Check if user has transport_coordinator role
		hasCoordinatorRole := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_COORDINATOR {
				hasCoordinatorRole = true
				break
			}
		}

		if hasCoordinatorRole && routeID != 0 {
			coordinatorRoute, err := repository.GetCoordinatorByRoute(routeID)
			if err == nil && coordinatorRoute != nil && coordinatorRoute.CoordinatorID == user.ID {
				handler(w, r)
				return
			}
		}

		// Check if user has transport_conductor role and is assigned to this route
		hasConductorRole := false
		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_CONDUCTOR {
				hasConductorRole = true
				break
			}
		}

		if hasConductorRole && routeID != 0 {
			assigned, err := repository.IsConductorAssignedToRoute(user.ID, routeID)
			if err == nil && assigned {
				handler(w, r)
				return
			}
		}

		req.SendSuccessResponse(w, false, nil, "Unauthorized - You can only access your assigned route", http.StatusForbidden)
	}
}

// AuthMiddlewareDispatcher wraps a handler with dispatcher authorization check
// Dispatcher = has transport_dispatcher role OR is transport lead/admin/gideon
func AuthMiddlewareDispatcher(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser(r)

		if isTransportLead(user) {
			handler(w, r)
			return
		}

		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_DISPATCHER {
				handler(w, r)
				return
			}
		}

		req.SendSuccessResponse(w, false, nil, "Unauthorized - Dispatcher access required", http.StatusForbidden)
	}
}

// AuthMiddlewareCoordinatorOrDispatcher wraps a handler for actions any
// coordinator or dispatcher should be able to perform (e.g. escalating an
// alert) — unlike AuthMiddlewareTransportLeadOrOps, this doesn't restrict
// dispatcher access to /status paths, and it actually checks the
// coordinator role instead of never checking it at all.
func AuthMiddlewareCoordinatorOrDispatcher(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser(r)

		if isTransportLead(user) {
			handler(w, r)
			return
		}

		if userUsecase.CallerHasRole(user, userModel.ROLE_TRANSPORT_COORDINATOR) || userUsecase.CallerHasRole(user, userModel.ROLE_TRANSPORT_DISPATCHER) {
			handler(w, r)
			return
		}

		req.SendSuccessResponse(w, false, nil, "Unauthorized - Coordinator or Dispatcher access required", http.StatusForbidden)
	}
}

// AuthMiddlewareConductor wraps a handler with conductor authorization check
// Conductor = has transport_conductor role OR is transport lead/admin/gideon
// Ownership of the specific vehicle assignment is verified in the usecase layer
func AuthMiddlewareConductor(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser(r)

		if isTransportLead(user) {
			handler(w, r)
			return
		}

		for _, role := range user.Roles {
			if role.Role != nil && role.Role.Name == userModel.ROLE_TRANSPORT_CONDUCTOR {
				handler(w, r)
				return
			}
		}

		req.SendSuccessResponse(w, false, nil, "Unauthorized - Conductor access required", http.StatusForbidden)
	}
}

// isTransportLead checks if user has transport lead role (transport_lead + admin).
// Gideon is an operation-only role and has no transport authority.
func isTransportLead(user userModel.Users) bool {
	for _, role := range user.Roles {
		if role.Role != nil {
			if role.Role.Name == userModel.ROLE_TRANSPORT_LEAD ||
				role.Role.Name == userModel.ROLE_ADMIN {
				return true
			}
		}
	}
	return false
}
