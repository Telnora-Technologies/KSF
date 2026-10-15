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
	"github.com/ksf-service/pkg/transport/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	req "github.com/ksf-service/utils/http"
)

// Router sets up all transport routes
func Router(router *mux.Router) {
	registerRoutes(router, req.AuthMiddleware)
}

// registerRoutes wires every transport route. The sign-in step is a parameter only so a test can serve the real
// routes with a fake sign-in; Router always passes the real one.
func registerRoutes(router *mux.Router, auth func(http.Handler) http.Handler) {
	baseRoute := router.PathPrefix("/api/v1/transport").Subrouter()

	// All transport routes require authentication
	baseRoute.Use(auth)
	// Owner decision 2026-10-15: M&E has no business with transport at all.
	baseRoute.Use(refuseMonitoringMiddleware)
	// Program/route-scoped calls only for people on that program (Admin: all).
	baseRoute.Use(programScopeMiddleware)

	// ==================== DASHBOARD ROUTES ====================
	baseRoute.HandleFunc("/dashboard/overview", GetDashboardOverviewHandler).Methods("GET")
	// Transport Lead's own team - every Dispatcher/Coordinator/Conductor on
	// their operation(s), not the generic per-role-group leadership screen
	baseRoute.HandleFunc("/my-team", AuthMiddlewareTransportLead(GetMyTransportTeamHandler)).Methods("GET")

	// ==================== PROGRAM ROUTES ====================
	programsRoute := baseRoute.PathPrefix("/programs").Subrouter()
	// Operations the caller may create a program for — feeds the Create
	// Program screen's operation picker
	programsRoute.HandleFunc("/creatable-operations", GetProgramCreatableOperationsHandler).Methods("GET")
	// Create program - requires transport lead role
	programsRoute.HandleFunc("", AuthMiddlewareTransportLead(CreateProgramHandler)).Methods("POST")
	// Get all programs - transport staff (Lead/Dispatcher/Coordinator) only.
	// G5: previously had no role check at all beyond being signed in.
	programsRoute.HandleFunc("", AuthMiddlewareTransportViewer(GetAllProgramsHandler)).Methods("GET")
	// Get program by ID - same scope as above.
	programsRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportViewer(GetProgramHandler)).Methods("GET")
	// Update program - requires transport lead role
	programsRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(UpdateProgramHandler)).Methods("PUT")
	// Update program status - requires transport lead role
	programsRoute.HandleFunc("/{id:[0-9]+}/status", AuthMiddlewareTransportLead(UpdateProgramStatusHandler)).Methods("PUT")
	// Delete program - requires transport lead role
	programsRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareTransportLead(DeleteProgramHandler)).Methods("DELETE")
	// Program staff list: who works the program, and who may be added.
	programsRoute.HandleFunc("/{id:[0-9]+}/staff", GetProgramStaffHandler).Methods("GET")
	programsRoute.HandleFunc("/{id:[0-9]+}/staff", AuthMiddlewareTransportLead(AddProgramStaffHandler)).Methods("POST")
	programsRoute.HandleFunc("/{id:[0-9]+}/staff/{user_id:[0-9]+}", AuthMiddlewareTransportLead(RemoveProgramStaffHandler)).Methods("DELETE")
	programsRoute.HandleFunc("/{id:[0-9]+}/eligible-coordinators", GetProgramEligibleCoordinatorsHandler).Methods("GET")
	programsRoute.HandleFunc("/{id:[0-9]+}/eligible-conductors", GetProgramEligibleConductorsHandler).Methods("GET")
	baseRoute.HandleFunc("/staff-pool", AuthMiddlewareTransportLead(GetStaffPoolHandler)).Methods("GET")
	// Get routes by program - same scope as the program endpoints above.
	programsRoute.HandleFunc("/{program_id:[0-9]+}/routes", AuthMiddlewareTransportViewer(GetRoutesByProgramHandler)).Methods("GET")

	// ==================== ROUTE ROUTES ====================
	routesRoute := baseRoute.PathPrefix("/routes").Subrouter()
	// Create route - requires transport lead role
	routesRoute.HandleFunc("", AuthMiddlewareTransportLead(CreateRouteHandler)).Methods("POST")
	// Get all routes - Lead/Dispatcher only (Coordinator only ever needs their
	// own assigned route, via the id-scoped endpoint below). G5: previously
	// had no role check at all - any signed-in account, transport or not,
	// could read every route in the organisation.
	routesRoute.HandleFunc("", AuthMiddlewareTransportLeadOrDispatcher(GetAllRoutesHandler)).Methods("GET")
	// Get route by ID - coordinators can only view their assigned route
	routesRoute.HandleFunc("/{id:[0-9]+}", AuthMiddlewareRouteAccess(GetRouteHandler)).Methods("GET")
	// Get alerts for one route - same access scope as the route itself.
	// Added for web's RouteDetail.tsx, which called this path all along
	// with no backend route ever registered for it.
	routesRoute.HandleFunc("/{id:[0-9]+}/alerts", AuthMiddlewareRouteAccess(GetRouteAlertsHandler)).Methods("GET")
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
	// Roster conductors onto a route (many per route) - requires transport lead role
	baseRoute.HandleFunc("/routes/{route_id:[0-9]+}/conductors", AuthMiddlewareTransportLead(AssignRouteConductorHandler)).Methods("POST")
	baseRoute.HandleFunc("/routes/{route_id:[0-9]+}/conductors", AuthMiddlewareRouteAccess(GetRouteConductorsHandler)).Methods("GET")
	baseRoute.HandleFunc("/routes/{route_id:[0-9]+}/conductors/{conductor_id:[0-9]+}", AuthMiddlewareTransportLead(RemoveRouteConductorHandler)).Methods("DELETE")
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
	// Conductor checks themselves into a specific vehicle on a route they're
	// rostered onto - self-service, not assigned by someone else
	baseRoute.HandleFunc("/vehicle-assignments/{id:[0-9]+}/checkin", AuthMiddlewareConductor(CheckInConductorHandler)).Methods("POST")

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
	// Conductor views the route(s) they're rostered onto, to pick a vehicle to check into
	baseRoute.HandleFunc("/conductor/my-routes", AuthMiddlewareConductor(GetMyConductorRoutesHandler)).Methods("GET")

	// ==================== ALERT ROUTES ====================
	alertsRoute := baseRoute.PathPrefix("/alerts").Subrouter()
	// Create alert - Lead/Dispatcher/Coordinator only. G5, owner's decision
	// 2026-09-25: this used to allow any authenticated account regardless of
	// role - narrowed to actual transport staff only.
	alertsRoute.HandleFunc("", AuthMiddlewareTransportStaff(CreateAlertHandler)).Methods("POST")
	// Get alerts by program
	alertsRoute.HandleFunc("/program/{program_id:[0-9]+}", GetAlertsByProgramHandler).Methods("GET")
	// Get alert by ID
	alertsRoute.HandleFunc("/{id:[0-9]+}", GetAlertHandler).Methods("GET")
	// Resolve alert - Lead or Dispatcher. G5: the app's own permission model
	// (frontend transportPermissions.ts: canResolveAlerts = isTransportLead ||
	// isDispatcher) already says Dispatcher should be able to do this, and the
	// Dispatcher's own Alerts screen shows a working Resolve button - but this
	// route was Lead-only, so every Dispatcher tap failed with a permission
	// error. AuthMiddlewareDispatcher grants exactly Lead/Admin or Dispatcher.
	alertsRoute.HandleFunc("/{id:[0-9]+}/resolve", AuthMiddlewareDispatcher(ResolveAlertHandler)).Methods("PUT")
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

// refuseMonitoringMiddleware shuts M&E out of every transport route, including
// the ones that carry no role check of their own (fleet, alerts, dashboard,
// return transport, eligible lists). A person who is M&E AND also holds a
// transport role or Admin is not refused: the other role decides.
func refuseMonitoringMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if usecase.IsMonitoringOnly(req.GetLoggedInUser(r)) {
			req.SendSuccessResponse(w, false, nil, "Unauthorized - Transport staff access required", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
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

// AuthMiddlewareTransportLeadOrDispatcher wraps a handler for read actions
// meant for Transport Lead or Dispatcher only (e.g. browsing every route in
// the organisation) — not Coordinator (who only ever needs their own
// assigned route) or any non-transport role.
func AuthMiddlewareTransportLeadOrDispatcher(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser(r)
		if isTransportLead(user) || userUsecase.CallerHasRole(user, userModel.ROLE_TRANSPORT_DISPATCHER) {
			handler(w, r)
			return
		}
		req.SendSuccessResponse(w, false, nil, "Unauthorized - Transport Lead or Dispatcher access required", http.StatusForbidden)
	}
}

// AuthMiddlewareTransportStaff wraps a handler for an action any of the 3
// working transport roles (Lead, Dispatcher, Coordinator) may take — not
// Conductor, and not every other signed-in account. G5: used for
// raising a transport alert, which previously had no role check at all.
func AuthMiddlewareTransportStaff(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser(r)
		if isTransportLead(user) ||
			userUsecase.CallerHasRole(user, userModel.ROLE_TRANSPORT_DISPATCHER) ||
			userUsecase.CallerHasRole(user, userModel.ROLE_TRANSPORT_COORDINATOR) {
			handler(w, r)
			return
		}
		req.SendSuccessResponse(w, false, nil, "Unauthorized - Transport staff access required", http.StatusForbidden)
	}
}

// AuthMiddlewareTransportViewer wraps a handler for read-only transport
// program/route data meant for anyone actually working transport (Lead,
// Dispatcher, Coordinator). M&E is not let in (owner decision 2026-10-15).
// G5: these program/route-list
// endpoints previously had no role check at all beyond being signed in, so
// any authenticated account of any role — not just transport staff —
// could read every transport route and program in the organisation.
func AuthMiddlewareTransportViewer(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := req.GetLoggedInUser(r)
		if isTransportLead(user) ||
			userUsecase.CallerHasRole(user, userModel.ROLE_TRANSPORT_DISPATCHER) ||
			userUsecase.CallerHasRole(user, userModel.ROLE_TRANSPORT_COORDINATOR) {
			handler(w, r)
			return
		}
		req.SendSuccessResponse(w, false, nil, "Unauthorized - Transport staff access required", http.StatusForbidden)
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
