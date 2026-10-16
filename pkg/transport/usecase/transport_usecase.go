package usecase

import (
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	"github.com/ksf-service/pkg/transport/model"
	"github.com/ksf-service/pkg/transport/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/misc"
)

// isRosteredAsRoleOnOperation reports whether userId is currently on
// operationId's roster holding role — the operation-scoped check the plain
// "does this account hold the role anywhere" checks below used to skip,
// which let a coordinator/conductor be picked from any operation, not just
// the one their route actually belongs to.
func isRosteredAsRoleOnOperation(userId, operationId uint, role userModel.Role) (bool, error) {
	members, err := specialRolesUsecase.GetGroupMembers(operationId, specialRolesModel.SpecialRole(role))
	if err != nil {
		return false, err
	}
	for _, m := range members {
		if m.UserID == userId {
			return true, nil
		}
	}
	return false, nil
}

// operationIdForRoute looks up the operation a route belongs to, via its
// program — the only link between a route and an operation.
func operationIdForRoute(routeId uint) (uint, error) {
	route, err := repository.GetRouteByID(routeId)
	if err != nil {
		return 0, err
	}
	program, err := repository.GetProgramByID(route.ProgramID)
	if err != nil {
		return 0, err
	}
	if program.OperationID == nil {
		return 0, nil
	}
	return *program.OperationID, nil
}

// ==================== PROGRAM USE CASES ====================

// CreateProgram creates a new transport program. Admin may create one for any
// operation; anyone else must be that operation's own rostered Transport Lead
// — the same "you only act on what you're actually assigned to" rule as
// everywhere else in this app, now that a program is tied to one operation.
func CreateProgram(req model.TransportProgramRequest, creator userModel.Users) (*model.TransportProgram, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	// Admin, or anyone holding the Transport Lead role on their account, may
	// create a program. A program is its own event: linking an operation is
	// optional, and a lead who is only rostered (not permanent) can still create
	// one for the operation they lead.
	if !userUsecase.CallerHasRole(creator, userModel.ROLE_ADMIN) && !userUsecase.CallerHasRole(creator, userModel.ROLE_TRANSPORT_LEAD) {
		isLead := false
		if req.OperationID != nil {
			var err error
			isLead, err = isRosteredAsRoleOnOperation(creator.ID, *req.OperationID, userModel.ROLE_TRANSPORT_LEAD)
			if err != nil {
				return nil, err
			}
		}
		if !isLead {
			return nil, fmt.Errorf("only an Admin or a Transport Lead can create a transport program")
		}
	}

	program := &model.TransportProgram{
		Name:         req.Name,
		VenueName:    req.VenueName,
		VenueAddress: req.VenueAddress,
		PickupWindow: req.PickupWindow,
		ReturnWindow: req.ReturnWindow,
		ShiftType:    model.ShiftType(req.ShiftType),
		StartTime:    req.StartTime,
		EndTime:      req.EndTime,
		Notes:        req.Notes,
		ProgramDate:  req.ProgramDate,
		CreatorId:    creator.ID,
		Status:       model.PROGRAM_STATUS_PLANNED,
		OperationID:  req.OperationID,
	}

	if err := repository.CreateProgram(program); err != nil {
		return nil, err
	}

	// A Lead who creates a program is on its staff list from the start.
	if userUsecase.CallerHasRole(creator, userModel.ROLE_TRANSPORT_LEAD) {
		_ = database.GetDB().Create(&model.TransportProgramStaff{
			ProgramID: program.ID, UserID: creator.ID, Role: string(userModel.ROLE_TRANSPORT_LEAD), AddedBy: creator.ID,
		}).Error
	}

	// Log the operation
	LogOperation(creator.ID, "create_program", "program", program.ID, program.Name,
		fmt.Sprintf("Program created: %s at %s", program.Name, program.VenueName))

	return program, nil
}

// GetProgramCreatableOperations lists the operations actor may create a
// transport program for — every active operation for Admin, or only the
// active operations actor is rostered as Transport Lead of for anyone else.
// This is what the Create Program screen's operation picker is built from.
func GetProgramCreatableOperations(actor userModel.Users) ([]operationsModel.Operations, error) {
	var ops []operationsModel.Operations
	db := database.GetDB()
	// Operation is optional now, so a permanent Lead may link any active one.
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(actor, userModel.ROLE_TRANSPORT_LEAD) {
		if err := db.Where("status = ?", operationsModel.OperationStatusActive).Find(&ops).Error; err != nil {
			return nil, err
		}
		return ops, nil
	}
	ids, err := specialRolesUsecase.GetActiveRosterOperationIdsForRole(actor.ID, specialRolesModel.SpecialRole(userModel.ROLE_TRANSPORT_LEAD))
	if err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return ops, nil
	}
	if err := db.Where("id IN ?", ids).Find(&ops).Error; err != nil {
		return nil, err
	}
	return ops, nil
}

// GetEligibleCoordinators lists everyone currently rostered as
// transport_coordinator on operationId — what a Transport Lead picks a
// route's coordinator from.
func GetEligibleCoordinators(operationId uint) ([]userModel.Users, error) {
	return eligibleRosterUsers(operationId, userModel.ROLE_TRANSPORT_COORDINATOR)
}

// GetEligibleConductors lists everyone currently rostered as
// transport_conductor on operationId — what a route's coordinator picks a
// vehicle's conductor from.
func GetEligibleConductors(operationId uint) ([]userModel.Users, error) {
	return eligibleRosterUsers(operationId, userModel.ROLE_TRANSPORT_CONDUCTOR)
}

func eligibleRosterUsers(operationId uint, role userModel.Role) ([]userModel.Users, error) {
	members, err := specialRolesUsecase.GetGroupMembers(operationId, specialRolesModel.SpecialRole(role))
	if err != nil {
		return nil, err
	}
	users := make([]userModel.Users, 0, len(members))
	for _, m := range members {
		if m.User != nil {
			users = append(users, *m.User)
		}
	}
	return users, nil
}

// GetMyTransportTeam lists every Dispatcher, Coordinator and Conductor
// working transport on each active operation actor is rostered as
// transport_lead of — the Lead's own chain of command. Deliberately not
// gated by the roster "is_lead" flag (see TransportTeamGroup) — that flag is
// for the generic per-role-group leadership screen every other role shares,
// not this one.
func GetMyTransportTeam(actor userModel.Users) ([]model.TransportTeamGroup, error) {
	groups, err := getMyProgramTeams(actor)
	if err != nil {
		return nil, err
	}
	legacy, err := getMyRosterTeams(actor)
	if err != nil {
		return nil, err
	}
	return append(groups, legacy...), nil
}

// getMyProgramTeams: one group per program the actor can see - its staff by role.
func getMyProgramTeams(actor userModel.Users) ([]model.TransportTeamGroup, error) {
	programs, _, err := repository.GetAllPrograms("", 1, 200, visibleProgramScope(actor))
	if err != nil {
		return nil, err
	}
	groups := make([]model.TransportTeamGroup, 0, len(programs))
	for i := range programs {
		p := programs[i]
		g := model.TransportTeamGroup{ProgramID: p.ID, ProgramName: p.Name}
		if p.OperationID != nil {
			g.OperationID = *p.OperationID
			if p.Operation != nil {
				g.OperationName = p.Operation.Name
			}
		}
		if g.Dispatchers, err = programStaffUsers(&p, userModel.ROLE_TRANSPORT_DISPATCHER); err != nil {
			return nil, err
		}
		if g.Coordinators, err = programStaffUsers(&p, userModel.ROLE_TRANSPORT_COORDINATOR); err != nil {
			return nil, err
		}
		if g.Conductors, err = programStaffUsers(&p, userModel.ROLE_TRANSPORT_CONDUCTOR); err != nil {
			return nil, err
		}
		groups = append(groups, g)
	}
	return groups, nil
}

func getMyRosterTeams(actor userModel.Users) ([]model.TransportTeamGroup, error) {
	operationIds, err := specialRolesUsecase.GetActiveRosterOperationIdsForRole(actor.ID, specialRolesModel.SpecialRole(userModel.ROLE_TRANSPORT_LEAD))
	if err != nil {
		return nil, err
	}
	if len(operationIds) == 0 {
		return []model.TransportTeamGroup{}, nil
	}

	var operations []operationsModel.Operations
	if err := database.GetDB().Where("id IN ?", operationIds).Find(&operations).Error; err != nil {
		return nil, err
	}

	groups := make([]model.TransportTeamGroup, 0, len(operations))
	for _, op := range operations {
		dispatchers, err := eligibleRosterUsers(op.ID, userModel.ROLE_TRANSPORT_DISPATCHER)
		if err != nil {
			return nil, err
		}
		coordinators, err := eligibleRosterUsers(op.ID, userModel.ROLE_TRANSPORT_COORDINATOR)
		if err != nil {
			return nil, err
		}
		conductors, err := eligibleRosterUsers(op.ID, userModel.ROLE_TRANSPORT_CONDUCTOR)
		if err != nil {
			return nil, err
		}
		groups = append(groups, model.TransportTeamGroup{
			OperationID:   op.ID,
			OperationName: op.Name,
			Dispatchers:   dispatchers,
			Coordinators:  coordinators,
			Conductors:    conductors,
		})
	}

	return groups, nil
}

// GetProgram retrieves a program by ID
func GetProgram(id uint) (*model.TransportProgram, error) {
	return repository.GetProgramByID(id)
}

// GetAllPrograms retrieves all programs
func GetAllPrograms(status string, page, limit int, actor userModel.Users) ([]model.TransportProgram, int64, error) {
	return repository.GetAllPrograms(status, page, limit, visibleProgramScope(actor))
}

// UpdateProgram updates a program. CreateProgram validates Name/VenueName/
// VenueAddress/PickupWindow/ReturnWindow/ProgramDate as required; this edit
// path never did, so a request could blank any of those in a way create
// would have rejected outright.
func UpdateProgram(id uint, req model.TransportProgramRequest, user userModel.Users) (*model.TransportProgram, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}
	program, err := repository.GetProgramByID(id)
	if err != nil {
		return nil, err
	}

	updates := map[string]interface{}{
		"name":          req.Name,
		"venue_name":    req.VenueName,
		"venue_address": req.VenueAddress,
		"pickup_window": req.PickupWindow,
		"return_window": req.ReturnWindow,
		"shift_type":    req.ShiftType,
		"start_time":    req.StartTime,
		"end_time":      req.EndTime,
		"notes":         req.Notes,
		"program_date":  req.ProgramDate,
	}

	if err := repository.UpdateProgram(id, updates); err != nil {
		return nil, err
	}

	// Log the operation
	LogOperation(user.ID, "update_program", "program", id, program.Name,
		fmt.Sprintf("Program updated by %s", user.UserName))

	return repository.GetProgramByID(id)
}

// UpdateProgramStatus updates program status
func UpdateProgramStatus(id uint, status model.ProgramStatus, user userModel.Users) error {
	program, err := repository.GetProgramByID(id)
	if err != nil {
		return err
	}

	if err := repository.UpdateProgramStatus(id, status); err != nil {
		return err
	}

	// Log the operation
	LogOperation(user.ID, "update_program_status", "program", id, program.Name,
		fmt.Sprintf("Status changed to %s", status))

	return nil
}

// DeleteProgram deletes a program
func DeleteProgram(id uint, user userModel.Users) error {
	program, err := repository.GetProgramByID(id)
	if err != nil {
		return err
	}

	if err := repository.DeleteProgram(id); err != nil {
		return err
	}

	// Log the operation
	LogOperation(user.ID, "delete_program", "program", id, program.Name,
		fmt.Sprintf("Program deleted by %s", user.UserName))

	return nil
}

// GetProgramOverview gets dashboard metrics for a program
func GetProgramOverview(programID uint) (*model.ProgramOverviewMetrics, error) {
	metrics, err := repository.GetProgramOverviewMetrics(programID)
	if err != nil {
		return nil, err
	}
	// Found while building the real Transport Command screen (C7e): RoutesRequiringAction
	// was always 0. TransportRoute.CapacityGap is a calculated, not persisted, field
	// (`gorm:"-"`), so the repository's own "WHERE capacity_gap < 0" filtered against a
	// database column that never actually exists - GORM silently failed the query and left
	// the count at its zero value. Recomputed here the same way GetRoutesByProgram already
	// does it correctly (assigned seats vs. latest confirmed headcount, per route).
	routes, err := GetRoutesByProgram(programID)
	if err != nil {
		return nil, err
	}
	var routesRequiringAction int64
	for _, route := range routes {
		if route.CapacityGap < 0 {
			routesRequiringAction++
		}
	}
	metrics.RoutesRequiringAction = routesRequiringAction
	return metrics, nil
}

// ==================== ROUTE USE CASES ====================

// CreateRoute creates a new transport route
func CreateRoute(req model.TransportRouteRequest, creator userModel.Users) (*model.TransportRoute, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	// Verify program exists
	_, err := repository.GetProgramByID(req.ProgramID)
	if err != nil {
		return nil, fmt.Errorf("program not found")
	}

	route := &model.TransportRoute{
		Name:                req.Name,
		ProgramID:           req.ProgramID,
		MeetingPointAddress: req.MeetingPointAddress,
		MeetingPointLat:     req.MeetingPointLat,
		MeetingPointLng:     req.MeetingPointLng,
		PickupTimeWindow:    req.PickupTimeWindow,
		ExpectedAttendance:  req.ExpectedAttendance,
		EstimatedArrival:    req.EstimatedArrival,
		Notes:               req.Notes,
		CreatorId:           creator.ID,
		Status:              model.ROUTE_STATUS_PLANNED,
	}

	if err := repository.CreateRoute(route); err != nil {
		return nil, err
	}

	// Log the operation
	LogOperation(creator.ID, "create_route", "route", route.ID, route.Name,
		fmt.Sprintf("Route created for program %d: %s", req.ProgramID, route.Name))

	return route, nil
}

// GetRoute retrieves a route by ID with all details
func GetRoute(id uint) (*model.RouteDetailView, error) {
	route, err := repository.GetRouteByID(id)
	if err != nil {
		return nil, err
	}

	// Get coordinator
	coordinator, _ := repository.GetCoordinatorByRoute(id)

	// Get vehicle assignments
	assignments, _ := repository.GetVehicleAssignmentsByRoute(id, false)
	vehicleViews := make([]model.VehicleAssignmentView, 0)
	for _, assignment := range assignments {
		if assignment.Vehicle != nil {
			vehicleViews = append(vehicleViews, model.VehicleAssignmentView{
				ID:              assignment.ID,
				VehicleID:       assignment.VehicleID,
				VehicleType:     assignment.Vehicle.VehicleType,
				Capacity:        assignment.Vehicle.Capacity,
				DriverName:      getDriverName(assignment.Vehicle.Driver),
				PlateNumber:     assignment.Vehicle.PlateNumber,
				VehicleImageURL: assignment.Vehicle.VehicleImageURL,
				CurrentStatus:   string(assignment.Status),
			})
		}
	}

	// Get latest confirmed count
	latestData, _ := repository.GetLatestRouteData(id)
	latestCount := 0
	if latestData != nil {
		latestCount = latestData.ConfirmedLiveCount
	}

	// Get latest coordinator submission data
	coordinatorData, _ := repository.GetLatestCoordinatorSubmissionData(id)

	// Calculate capacity gap
	totalSeats := 0
	for _, v := range vehicleViews {
		totalSeats += v.Capacity
	}
	capacityGap := totalSeats - latestCount

	// Get data logs
	logs, _ := repository.GetRouteDataLogs(id, 50)

	// Get messages
	messages, _ := repository.GetMessagesByRoute(id, 50)

	view := &model.RouteDetailView{
		Route:                 *route,
		Coordinator:           nil,
		Vehicles:              vehicleViews,
		LatestConfirmedCount:  latestCount,
		CurrentCapacityGap:    capacityGap,
		LatestCoordinatorData: coordinatorData,
		DataLogEntries:        logs,
		Messages:              messages,
	}

	if coordinator != nil && coordinator.Coordinator != nil {
		view.Coordinator = coordinator.Coordinator
	}

	return view, nil
}

// GetRoutesByProgram retrieves routes for a program
func GetRoutesByProgram(programID uint) ([]model.TransportRoute, error) {
	routes, err := repository.GetRoutesByProgram(programID)
	if err != nil {
		return nil, err
	}

	// Enrich routes with capacity gap
	for i := range routes {
		assignments, _ := repository.GetVehicleAssignmentsByRoute(routes[i].ID, false)
		totalSeats := 0
		for _, a := range assignments {
			if a.Vehicle != nil {
				totalSeats += a.Vehicle.Capacity
			}
		}

		latestData, _ := repository.GetLatestRouteData(routes[i].ID)
		latestCount := 0
		if latestData != nil {
			latestCount = latestData.ConfirmedLiveCount
		}

		routes[i].CapacityGap = totalSeats - latestCount
		routes[i].TotalSeats = totalSeats
		routes[i].ConfirmedCount = latestCount

		// Set risk level
		if routes[i].CapacityGap < 0 {
			routes[i].RiskLevel = "high"
		} else if routes[i].CapacityGap < 10 {
			routes[i].RiskLevel = "medium"
		} else {
			routes[i].RiskLevel = "low"
		}
	}

	return routes, nil
}

// GetAllRoutes retrieves all routes
func GetAllRoutes(page, limit int) ([]model.TransportRoute, int64, error) {
	return repository.GetAllRoutes(page, limit, nil)
}

// UpdateRoute updates a route
func UpdateRoute(id uint, req model.TransportRouteRequest, user userModel.Users) (*model.TransportRoute, error) {
	route, err := repository.GetRouteByID(id)
	if err != nil {
		return nil, err
	}

	updates := map[string]interface{}{
		"name":                  req.Name,
		"meeting_point_address": req.MeetingPointAddress,
		"meeting_point_lat":     req.MeetingPointLat,
		"meeting_point_lng":     req.MeetingPointLng,
		"pickup_time_window":    req.PickupTimeWindow,
		"expected_attendance":   req.ExpectedAttendance,
		"estimated_arrival":     req.EstimatedArrival,
		"notes":                 req.Notes,
		"last_update_time":      time.Now(),
	}

	if err := repository.UpdateRoute(id, updates); err != nil {
		return nil, err
	}

	// Log the operation
	LogOperation(user.ID, "update_route", "route", id, route.Name,
		fmt.Sprintf("Route updated by %s", user.UserName))

	return repository.GetRouteByID(id)
}

// UpdateRouteStatus updates route status
func UpdateRouteStatus(id uint, status model.RouteStatus, user userModel.Users) error {
	route, err := repository.GetRouteByID(id)
	if err != nil {
		return err
	}

	if err := repository.UpdateRouteStatus(id, status); err != nil {
		return err
	}

	// Log the operation
	LogOperation(user.ID, "update_route_status", "route", id, route.Name,
		fmt.Sprintf("Status changed to %s", status))

	return nil
}

// PauseRoute halts an in-progress route, recording why and remembering
// which status to restore on resume.
func PauseRoute(id uint, reason string, user userModel.Users) error {
	route, err := repository.GetRouteByID(id)
	if err != nil {
		return err
	}
	if route.Status == model.ROUTE_STATUS_PAUSED {
		return fmt.Errorf("route is already paused")
	}
	if route.Status == model.ROUTE_STATUS_COMPLETED {
		return fmt.Errorf("cannot pause a completed route")
	}

	previousStatus := route.Status
	if err := repository.PauseRoute(id, previousStatus, reason); err != nil {
		return err
	}

	LogOperation(user.ID, "pause_route", "route", id, route.Name,
		fmt.Sprintf("Route paused by %s: %s", user.UserName, reason))

	return nil
}

// ResumeRoute restores a paused route to whatever status it was paused from.
func ResumeRoute(id uint, user userModel.Users) error {
	route, err := repository.GetRouteByID(id)
	if err != nil {
		return err
	}
	if route.Status != model.ROUTE_STATUS_PAUSED {
		return fmt.Errorf("route is not paused")
	}

	resumeStatus := model.ROUTE_STATUS_ACTIVE
	if route.PausedFromStatus != nil {
		resumeStatus = *route.PausedFromStatus
	}

	if err := repository.ResumeRoute(id, resumeStatus); err != nil {
		return err
	}

	LogOperation(user.ID, "resume_route", "route", id, route.Name,
		fmt.Sprintf("Route resumed by %s (back to %s)", user.UserName, resumeStatus))

	return nil
}

// DeleteRoute deletes a route
func DeleteRoute(id uint, user userModel.Users) error {
	route, err := repository.GetRouteByID(id)
	if err != nil {
		return err
	}

	if err := repository.DeleteRoute(id); err != nil {
		return err
	}

	// Log the operation
	LogOperation(user.ID, "delete_route", "route", id, route.Name,
		fmt.Sprintf("Route deleted by %s", user.UserName))

	return nil
}

// ==================== COORDINATOR USE CASES ====================

// AssignCoordinator assigns a coordinator to a route
func AssignCoordinator(routeID, coordinatorID uint, assignedBy userModel.Users) error {
	// Verify route exists
	route, err := repository.GetRouteByID(routeID)
	if err != nil {
		return err
	}

	// Verify coordinator exists
	coordinator, err := repository.GetUserByID(coordinatorID)
	if err != nil {
		return fmt.Errorf("coordinator not found")
	}

	// Verify they actually hold transport_coordinator on THIS route's
	// operation — previously anyone could be assigned regardless of role or
	// which operation they were rostered on.
	program, err := repository.GetProgramByID(route.ProgramID)
	if err != nil {
		return err
	}
	if err := RequireProgramAccess(assignedBy, program.ID); err != nil {
		return err
	}
	// A person who holds the Coordinator role but is not on the program team
	// yet is added to it here, in the same step (Admin/Lead only).
	added, err := ensureOnProgramTeam(program, coordinatorID, userModel.ROLE_TRANSPORT_COORDINATOR, assignedBy,
		"selected user is not a coordinator on this transport program")
	if err != nil {
		return err
	}

	assignment := &model.RouteCoordinator{
		RouteID:       routeID,
		CoordinatorID: coordinatorID,
		AssignedBy:    assignedBy.ID,
		IsActive:      true,
	}

	if err := repository.AssignCoordinator(assignment); err != nil {
		if added {
			undoProgramTeamAdd(program.ID, coordinatorID, userModel.ROLE_TRANSPORT_COORDINATOR)
		}
		return err
	}

	// Log the operation
	if added {
		LogOperation(assignedBy.ID, "assign_coordinator", "route", routeID, route.Name,
			fmt.Sprintf("Coordinator %s added to the program team and assigned to route %s by %s", coordinator.UserName, route.Name, assignedBy.UserName))
		return nil
	}
	LogOperation(assignedBy.ID, "assign_coordinator", "route", routeID, route.Name,
		fmt.Sprintf("Coordinator %s assigned by %s", coordinator.UserName, assignedBy.UserName))

	return nil
}

// RemoveCoordinator removes a coordinator from a route
func RemoveCoordinator(routeID uint, removedBy userModel.Users) error {
	route, err := repository.GetRouteByID(routeID)
	if err != nil {
		return err
	}

	if err := repository.RemoveCoordinator(routeID); err != nil {
		return err
	}

	// Log the operation
	LogOperation(removedBy.ID, "remove_coordinator", "route", routeID, route.Name,
		fmt.Sprintf("Coordinator removed by %s", removedBy.UserName))

	return nil
}

// GetCoordinatorRoute retrieves the route assigned to a coordinator
func GetCoordinatorRoute(coordinatorID uint) (*model.CoordinatorRouteView, error) {
	return repository.GetCoordinatorRouteView(coordinatorID)
}

// SubmitCoordinatorData allows a coordinator to submit field data
func SubmitCoordinatorData(routeID uint, req model.CoordinatorSubmissionRequest, coordinator userModel.Users) error {
	// Verify this coordinator is assigned to this route
	coordinatorRoute, err := repository.GetCoordinatorByRoute(routeID)
	if err != nil || coordinatorRoute == nil {
		return fmt.Errorf("you are not assigned to this route")
	}

	if coordinatorRoute.CoordinatorID != coordinator.ID {
		return fmt.Errorf("you are not the assigned coordinator for this route")
	}

	// G5c: a network retry of this exact submission (same coordinator, same
	// route, same numbers) used to always insert a second, separate log row
	// - not just noise, since the route's "how short are we" number and its
	// risk level are always recalculated from whichever row is newest, and
	// a duplicate could also fire a second "Capacity Shortage Detected"
	// alert. Treat an identical resubmission within a short window as the
	// same attempt succeeding twice, not two real updates.
	if last, err := repository.GetLatestRouteData(routeID); err == nil && last != nil &&
		last.CoordinatorID == coordinator.ID &&
		last.ConfirmedLiveCount == req.ConfirmedLiveCount &&
		last.RouteStatus == req.RouteStatus &&
		last.IssueFlags == req.IssueFlags &&
		last.Notes == req.Notes &&
		time.Since(last.CreatedAt) < 60*time.Second {
		return nil
	}

	// Create data log
	log := &model.RouteDataLog{
		RouteID:            routeID,
		CoordinatorID:      coordinator.ID,
		ConfirmedLiveCount: req.ConfirmedLiveCount,
		RouteStatus:        req.RouteStatus,
		IssueFlags:         req.IssueFlags,
		Notes:              req.Notes,
		SubmissionType:     "regular",
		Latitude:           req.Latitude,
		Longitude:          req.Longitude,
	}

	if req.PhotoBase64 != "" {
		data, contentType, parseErr := misc.ParseBase64Image(req.PhotoBase64)
		if parseErr != nil {
			return fmt.Errorf("invalid photo data: %w", parseErr)
		}
		link, uploadErr := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "transport_field_reports/",
		})
		if uploadErr != nil {
			return fmt.Errorf("failed to upload photo: %w", uploadErr)
		}
		log.PhotoURL = link
	}

	if err := repository.CreateRouteDataLog(log); err != nil {
		return err
	}

	// Update route last update time
	repository.UpdateRoute(routeID, map[string]interface{}{
		"last_update_time": time.Now(),
	})

	// Log the operation
	LogOperation(coordinator.ID, "submit_coordinator_data", "route_data_log", log.ID, "",
		fmt.Sprintf("Coordinator %s submitted data for route %d: %d attendees",
			coordinator.UserName, routeID, req.ConfirmedLiveCount))

	// Check for capacity shortage and create alert if needed
	checkAndCreateCapacityAlert(routeID, req.ConfirmedLiveCount, coordinatorRoute.Route.ProgramID)

	return nil
}

// checkAndCreateCapacityAlert checks if there's a capacity shortage and creates an alert
func checkAndCreateCapacityAlert(routeID uint, confirmedCount int, programID uint) {
	assignments, err := repository.GetVehicleAssignmentsByRoute(routeID, false)
	if err != nil {
		return
	}

	totalSeats := 0
	for _, a := range assignments {
		if a.Vehicle != nil {
			totalSeats += a.Vehicle.Capacity
		}
	}

	if confirmedCount > totalSeats {
		// Capacity shortage
		alert := &model.TransportAlert{
			Type:        model.ALERT_TYPE_CAPACITY_SHORTAGE,
			Severity:    model.ALERT_SEVERITY_HIGH,
			Title:       "Capacity Shortage Detected",
			Description: fmt.Sprintf("Route has %d confirmed attendees but only %d seats assigned", confirmedCount, totalSeats),
			RouteID:     &routeID,
			ProgramID:   programID,
		}

		if err := repository.CreateAlert(alert); err != nil {
			log.Printf("Failed to create capacity alert: %v", err)
		}
	}
}

// ==================== VEHICLE USE CASES ====================

// CreateVehicle creates a new transport vehicle
func CreateVehicle(req model.TransportVehicleRequest, creator userModel.Users) (*model.TransportVehicle, error) {
	vehicle := &model.TransportVehicle{
		PlateNumber: req.PlateNumber,
		VehicleType: req.VehicleType,
		Make:        req.Make,
		Model:       req.Model,
		Year:        req.Year,
		Color:       req.Color,
		Capacity:    req.Capacity,
		DriverName:  req.DriverName,
		DriverPhone: req.DriverPhone,
		DriverID:    req.DriverID,
		Notes:       req.Notes,
		CreatedBy:   creator.ID,
		IsActive:    true,
	}

	if err := repository.CreateVehicle(vehicle); err != nil {
		return nil, err
	}

	// Log the operation
	LogOperation(creator.ID, "create_vehicle", "vehicle", vehicle.ID, vehicle.PlateNumber,
		fmt.Sprintf("Vehicle %s created by %s", vehicle.PlateNumber, creator.UserName))

	return vehicle, nil
}

// GetVehicle retrieves a vehicle by ID
func GetVehicle(id uint) (*model.TransportVehicle, error) {
	return repository.GetVehicleByID(id)
}

// GetAllVehicles retrieves all vehicles
func GetAllVehicles(page, limit int, isActive *bool) ([]model.TransportVehicle, int64, error) {
	return repository.GetAllVehicles(page, limit, isActive)
}

// UpdateVehicle updates a vehicle
func UpdateVehicle(id uint, req model.TransportVehicleRequest, user userModel.Users) (*model.TransportVehicle, error) {
	vehicle, err := repository.GetVehicleByID(id)
	if err != nil {
		return nil, err
	}

	updates := map[string]interface{}{
		"plate_number": req.PlateNumber,
		"vehicle_type": req.VehicleType,
		"make":         req.Make,
		"model":        req.Model,
		"year":         req.Year,
		"color":        req.Color,
		"capacity":     req.Capacity,
		"driver_name":  req.DriverName,
		"driver_phone": req.DriverPhone,
		"driver_id":    req.DriverID,
		"notes":        req.Notes,
	}

	if err := repository.UpdateVehicle(id, updates); err != nil {
		return nil, err
	}

	// Log the operation
	LogOperation(user.ID, "update_vehicle", "vehicle", id, vehicle.PlateNumber,
		fmt.Sprintf("Vehicle updated by %s", user.UserName))

	return repository.GetVehicleByID(id)
}

// DeleteVehicle deletes a vehicle
func DeleteVehicle(id uint, user userModel.Users) error {
	vehicle, err := repository.GetVehicleByID(id)
	if err != nil {
		return err
	}

	if err := repository.DeleteVehicle(id); err != nil {
		return err
	}

	// Log the operation
	LogOperation(user.ID, "delete_vehicle", "vehicle", id, vehicle.PlateNumber,
		fmt.Sprintf("Vehicle deleted by %s", user.UserName))

	return nil
}

// GetVehicleHistory retrieves vehicle assignment history
func GetVehicleHistory(vehicleID uint) (*model.VehicleHistoryView, error) {
	vehicle, err := repository.GetVehicleByID(vehicleID)
	if err != nil {
		return nil, err
	}

	assignments, err := repository.GetVehicleAssignmentHistory(vehicleID)
	if err != nil {
		return nil, err
	}

	historyViews := make([]model.VehicleAssignmentHistory, 0)
	for _, a := range assignments {
		if a.Route != nil && a.Route.Program != nil {
			completedAt := (*time.Time)(nil)
			if a.Status == model.VEHICLE_STATUS_RETURN_COMPLETED {
				// Use updated_at as approximation for completion
				completedAt = &a.UpdatedAt
			}

			historyViews = append(historyViews, model.VehicleAssignmentHistory{
				ID:          a.ID,
				RouteName:   a.Route.Name,
				ProgramName: a.Route.Program.Name,
				ProgramDate: a.Route.Program.ProgramDate,
				AssignedAt:  a.AssignedAt,
				CompletedAt: completedAt,
				Status:      string(a.Status),
			})
		}
	}

	return &model.VehicleHistoryView{
		VehicleID:   vehicleID,
		PlateNumber: vehicle.PlateNumber,
		Assignments: historyViews,
	}, nil
}

// ==================== VEHICLE ASSIGNMENT USE CASES ====================

// AssignVehicleToRoute assigns a vehicle to a route
func AssignVehicleToRoute(req model.VehicleAssignmentRequest, assignedBy userModel.Users) (*model.VehicleAssignment, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	// Verify route exists
	route, err := repository.GetRouteByID(req.RouteID)
	if err != nil {
		return nil, err
	}

	// Verify vehicle exists
	vehicle, err := repository.GetVehicleByID(req.VehicleID)
	if err != nil {
		return nil, fmt.Errorf("vehicle not found")
	}

	assignment := &model.VehicleAssignment{
		RouteID:      req.RouteID,
		VehicleID:    req.VehicleID,
		AssignedBy:   assignedBy.ID,
		Status:       model.VEHICLE_STATUS_ASSIGNED,
		IsReturnTrip: req.IsReturnTrip,
		Notes:        req.Notes,
	}

	if err := repository.AssignVehicle(assignment, vehicle.PlateNumber); err != nil {
		return nil, err
	}

	// Log the operation
	tripType := "pickup"
	if req.IsReturnTrip {
		tripType = "return"
	}
	LogOperation(assignedBy.ID, "assign_vehicle", "vehicle_assignment", assignment.ID, "",
		fmt.Sprintf("Vehicle %s assigned to route %s for %s by %s",
			vehicle.PlateNumber, route.Name, tripType, assignedBy.UserName))

	return assignment, nil
}

// vehicleStatusRank orders a vehicle assignment's real-world journey:
// assigned -> dispatched -> arrived at pickup -> loading -> departed pickup
// -> arrived at venue -> return loading -> return departed -> return
// completed. Used by validateStatusSequence to stop a status update from
// jumping backward (e.g. "arrived" recorded before "departed" ever was).
var vehicleStatusRank = map[model.VehicleAssignmentStatus]int{
	model.VEHICLE_STATUS_ASSIGNED:         0,
	model.VEHICLE_STATUS_DISPATCHED:       1,
	model.VEHICLE_STATUS_ARRIVED_PICKUP:   2,
	model.VEHICLE_STATUS_LOADING:          3,
	model.VEHICLE_STATUS_DEPARTED_PICKUP:  4,
	model.VEHICLE_STATUS_ARRIVED_VENUE:    5,
	model.VEHICLE_STATUS_RETURN_LOADING:   6,
	model.VEHICLE_STATUS_RETURN_DEPARTED:  7,
	model.VEHICLE_STATUS_RETURN_COMPLETED: 8,
}

// validateStatusSequence enforces that a status update only ever moves
// forward through the trip — never backward, and never re-asserting the
// stage it's already in. Shared by every path that can change a vehicle
// assignment's status (dispatcher/lead updates, conductor reports, and the
// return-vehicle-assignment path), so the rule can't be fixed on one door
// and left open on another.
//
// allowBackward lifts the forward-only restriction for a mis-tap correction.
// It must only be set true for a Transport Lead/Admin acting through
// UpdateVehicleStatus or UpdateReturnVehicleStatus — never for a conductor's
// own field report, where a "correction" indistinguishable from an accidental
// rewind should still require going through someone with oversight.
func validateStatusSequence(oldStatus, newStatus model.VehicleAssignmentStatus, allowBackward bool) error {
	newRank, ok := vehicleStatusRank[newStatus]
	if !ok {
		return fmt.Errorf("invalid vehicle status: %s", newStatus)
	}
	oldRank, ok := vehicleStatusRank[oldStatus]
	if !ok {
		// Unrecognized current status (shouldn't happen given the DB enum) —
		// don't block the update on something we can't compare.
		return nil
	}
	if newRank < oldRank && !allowBackward {
		return fmt.Errorf("cannot change status from %q to %q — status can only move forward through the trip (assigned -> dispatched -> arrived at pickup -> loading -> departed pickup -> arrived at venue -> return loading -> return departed -> return completed)", oldStatus, newStatus)
	}
	// newRank == oldRank is allowed as a no-op — re-asserting the current
	// status must succeed so a client can safely retry a report whose
	// response was lost, without that retry being read as "going backward."
	return nil
}

// UpdateVehicleStatus updates vehicle movement status
func UpdateVehicleStatus(assignmentID uint, req model.UpdateVehicleStatusRequest, updatedBy userModel.Users) error {
	if err := req.Validate(); err != nil {
		return err
	}

	assignment, err := repository.GetVehicleAssignmentByID(assignmentID)
	if err != nil {
		return err
	}

	if assignment.Route != nil && assignment.Route.Status == model.ROUTE_STATUS_PAUSED {
		return fmt.Errorf("this route is paused — resume it before updating a vehicle's status")
	}

	oldStatus := assignment.Status
	newStatus := model.VehicleAssignmentStatus(req.Status)

	canCorrectBackward := userUsecase.CallerHasRole(updatedBy, userModel.ROLE_ADMIN) ||
		userUsecase.CallerHasRole(updatedBy, userModel.ROLE_TRANSPORT_LEAD)
	if err := validateStatusSequence(oldStatus, newStatus, canCorrectBackward); err != nil {
		return err
	}

	if err := repository.UpdateVehicleAssignmentStatus(assignmentID, newStatus, req.Notes); err != nil {
		return err
	}

	// Log status change
	statusLog := &model.VehicleStatusLog{
		AssignmentID: assignmentID,
		OldStatus:    oldStatus,
		NewStatus:    newStatus,
		ChangedBy:    updatedBy.ID,
		Notes:        req.Notes,
	}
	repository.LogVehicleStatusChange(statusLog)

	// Log the operation
	LogOperation(updatedBy.ID, "update_vehicle_status", "vehicle_assignment", assignmentID, "",
		fmt.Sprintf("Vehicle status changed from %s to %s by %s", oldStatus, newStatus, updatedBy.UserName))

	return nil
}

// RemoveVehicleFromRoute removes a vehicle assignment
func RemoveVehicleFromRoute(assignmentID uint, removedBy userModel.Users) error {
	assignment, err := repository.GetVehicleAssignmentByID(assignmentID)
	if err != nil {
		return err
	}

	if err := repository.RemoveVehicleAssignment(assignmentID); err != nil {
		return err
	}

	// Log the operation
	vehiclePlate := ""
	if assignment.Vehicle != nil {
		vehiclePlate = assignment.Vehicle.PlateNumber
	}
	LogOperation(removedBy.ID, "remove_vehicle_assignment", "vehicle_assignment", assignmentID, vehiclePlate,
		fmt.Sprintf("Vehicle %s assignment removed by %s", vehiclePlate, removedBy.UserName))

	return nil
}

// GetVehicleAssignmentsByRoute gets all vehicle assignments for a route
func GetVehicleAssignmentsByRoute(routeID uint, isReturnTrip bool) ([]model.VehicleAssignment, error) {
	return repository.GetVehicleAssignmentsByRoute(routeID, isReturnTrip)
}

// GetVehicleAssignmentsByProgram gets every vehicle assignment across every
// route in a program.
func GetVehicleAssignmentsByProgram(programID uint) ([]model.VehicleAssignment, error) {
	return repository.GetVehicleAssignmentsByProgram(programID)
}

// ==================== ALERT USE CASES ====================

// CreateAlert creates a new transport alert
func CreateAlert(req model.CreateAlertRequest, createdBy userModel.Users) (*model.TransportAlert, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	alert := &model.TransportAlert{
		Type:        req.Type,
		Severity:    req.Severity,
		Title:       req.Title,
		Description: req.Description,
		RouteID:     req.RouteID,
		VehicleID:   req.VehicleID,
		ProgramID:   req.ProgramID,
		IsResolved:  false,
	}

	if err := repository.CreateAlert(alert); err != nil {
		return nil, err
	}

	// Log the operation
	LogOperation(createdBy.ID, "create_alert", "alert", alert.ID, alert.Title,
		fmt.Sprintf("Alert created by %s: %s", createdBy.UserName, alert.Title))

	return alert, nil
}

// GetAlert retrieves an alert by ID
func GetAlert(id uint) (*model.TransportAlert, error) {
	return repository.GetAlertByID(id)
}

// GetAlertsByProgram retrieves alerts for a program
func GetAlertsByProgram(programID uint, isResolved *bool, severity string, page, limit int) ([]model.TransportAlert, int64, error) {
	return repository.GetAlertsByProgram(programID, isResolved, severity, page, limit)
}

// GetAlertsByRoute retrieves every alert raised against one specific route -
// the route detail screen's own alerts section, distinct from the
// program-wide list above.
func GetAlertsByRoute(routeID uint) ([]model.TransportAlert, error) {
	return repository.GetAlertsByRoute(routeID)
}

// ResolveAlert resolves an alert
func ResolveAlert(id uint, req model.ResolveAlertRequest, resolvedBy userModel.Users) error {
	if err := req.Validate(); err != nil {
		return err
	}

	alert, err := repository.GetAlertByID(id)
	if err != nil {
		return err
	}

	if alert.IsResolved {
		return fmt.Errorf("alert is already resolved")
	}

	if err := repository.ResolveAlert(id, resolvedBy.ID, req.ResolutionNotes); err != nil {
		return err
	}

	// Log the operation
	LogOperation(resolvedBy.ID, "resolve_alert", "alert", id, alert.Title,
		fmt.Sprintf("Alert resolved by %s", resolvedBy.UserName))

	return nil
}

// EscalateAlert escalates an alert to the transport lead
func EscalateAlert(id uint, user userModel.Users) error {
	alert, err := repository.GetAlertByID(id)
	if err != nil {
		return err
	}

	if alert.IsResolved {
		return fmt.Errorf("cannot escalate a resolved alert")
	}
	if alert.Status == model.ALERT_STATUS_ESCALATED {
		return fmt.Errorf("alert is already escalated")
	}

	if err := repository.EscalateAlert(id, user.ID); err != nil {
		return err
	}

	LogOperation(user.ID, "escalate_alert", "alert", id, alert.Title,
		fmt.Sprintf("Alert escalated to lead by %s", user.UserName))

	notifyTransportLeads(*alert, user)

	return nil
}

// activeTransportLeadIds returns the active people who hold the transport lead
// role, leaving out `except` (the person who escalated).
func activeTransportLeadIds(except uint) ([]uint, error) {
	db := database.GetDB()
	var ids []uint
	if err := db.Model(&userModel.UserRoles{}).
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name = ?", userModel.ROLE_TRANSPORT_LEAD).
		Distinct().
		Pluck("user_roles.user_id", &ids).Error; err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return nil, nil
	}
	var active []uint
	if err := db.Model(&userModel.Users{}).Scopes(userModel.ActiveAccounts).
		Where("users.id IN ? AND users.id <> ?", ids, except).
		Pluck("users.id", &active).Error; err != nil {
		return nil, err
	}
	return active, nil
}

// notifyTransportLeads rings the bell of every transport lead when an alert is
// escalated to them. The escalation itself is already saved; a failure here is
// logged, it must not undo it.
func notifyTransportLeads(alert model.TransportAlert, actor userModel.Users) {
	leads, err := activeTransportLeadIds(actor.ID)
	if err != nil {
		log.Printf("transport alert %d: could not find the transport lead: %v", alert.ID, err)
		return
	}
	if len(leads) == 0 {
		log.Printf("transport alert %d escalated but no active transport lead exists to tell", alert.ID)
		return
	}
	alertID := alert.ID
	title := "Transport alert escalated to you"
	body := fmt.Sprintf("%s %s escalated a %s alert (%s severity): %s",
		actor.Firstname, actor.Lastname, strings.ReplaceAll(string(alert.Type), "_", " "), alert.Severity, alert.Title)
	for _, id := range leads {
		if _, err := notificationsUsecase.CreateNotification(id, notificationsModel.NotifOperationalUpdate, title, body, "transport_alert", &alertID); err != nil {
			log.Printf("transport alert %d: notifying user %d failed: %v", alert.ID, id, err)
		}
	}
}

// MarkAlertInProgress records that someone has started working an alert,
// distinct from resolving it — previously the frontend's "In Progress"
// button called ResolveAlert with a canned note, silently closing the
// alert instead of marking it in progress.
func MarkAlertInProgress(id uint, user userModel.Users) error {
	alert, err := repository.GetAlertByID(id)
	if err != nil {
		return err
	}

	if alert.IsResolved {
		return fmt.Errorf("cannot mark a resolved alert in progress")
	}
	if alert.Status == model.ALERT_STATUS_ESCALATED {
		return fmt.Errorf("alert has already been escalated to the transport lead — it can no longer be silently reverted to in-progress")
	}

	if err := repository.MarkAlertInProgress(id, user.ID); err != nil {
		return err
	}

	LogOperation(user.ID, "mark_alert_in_progress", "alert", id, alert.Title,
		fmt.Sprintf("Alert marked in progress by %s", user.UserName))

	return nil
}

// GetActiveAlertCount gets count of active alerts for a program
func GetActiveAlertCount(programID uint) (int64, error) {
	return repository.CountActiveAlerts(programID)
}

// ==================== OPERATIONS LOG USE CASES ====================

// LogOperation logs a transport operation
func LogOperation(userID uint, action, entityType string, entityID uint, entityName, details string) {
	operationLog := &model.TransportOperationsLog{
		UserID:     userID,
		Action:     action,
		EntityType: entityType,
		EntityID:   entityID,
		EntityName: entityName,
		Details:    details,
	}

	if err := repository.LogOperation(operationLog); err != nil {
		fmt.Printf("Failed to log operation: %v\n", err)
	}
}

// GetOperationsLogs retrieves operation logs
// GetOperationsLogs lists the log for actor: Admin sees everything,
// everyone else only entries about programs they are on (plus their own
// entries and fleet entries).
func GetOperationsLogs(entityType string, entityID uint, page, limit int, actor userModel.Users) ([]model.TransportOperationsLog, int64, error) {
	ids, all, err := visibleProgramIDs(actor)
	if err != nil {
		return nil, 0, err
	}
	var scope *repository.OperationsLogScope
	if !all {
		scope = &repository.OperationsLogScope{UserID: actor.ID, ProgramIDs: ids}
	}
	return repository.GetOperationsLogs(entityType, entityID, page, limit, scope)
}

// ==================== RETURN TRANSPORT USE CASES ====================

// SubmitReturnData submits return data for a route
func SubmitReturnData(req model.ReturnDataRequest, submittedBy userModel.Users) error {
	// Verify this coordinator is assigned to this route
	routeID := uint(req.RouteID)
	coordinatorRoute, err := repository.GetCoordinatorByRoute(routeID)
	if err != nil || coordinatorRoute == nil {
		return fmt.Errorf("you are not assigned to this route")
	}

	if coordinatorRoute.CoordinatorID != submittedBy.ID {
		return fmt.Errorf("you are not the assigned coordinator for this route")
	}

	route, err := repository.GetRouteByID(routeID)
	if err != nil {
		return err
	}

	now := time.Now()
	returnData := &model.ReturnTransport{
		RouteID:             routeID,
		ProgramID:           route.ProgramID,
		ReturnExpectedCount: req.ReturnExpectedCount,
		ExtraRidersCount:    req.ExtraRidersCount,
		Notes:               req.Notes,
		SubmittedBy:         submittedBy.ID,
		SubmittedAt:         &now,
		IsActive:            true,
	}

	if err := repository.CreateReturnTransport(returnData); err != nil {
		return err
	}

	// Log the operation
	LogOperation(submittedBy.ID, "submit_return_data", "return_transport", returnData.ID, "",
		fmt.Sprintf("Return data submitted by %s for route %d", submittedBy.UserName, routeID))

	// Check for capacity shortage and create alert
	totalDemand := req.ReturnExpectedCount + req.ExtraRidersCount
	checkAndCreateReturnCapacityAlert(routeID, totalDemand, route.ProgramID)

	return nil
}

// checkAndCreateReturnCapacityAlert checks for return capacity shortage
func checkAndCreateReturnCapacityAlert(routeID uint, totalDemand int, programID uint) {
	// Get return vehicle assignments
	returnData, err := repository.GetReturnTransportByRoute(routeID)
	if err != nil || returnData == nil {
		return
	}

	assignments, err := repository.GetReturnVehicleAssignments(returnData.ID)
	if err != nil {
		return
	}

	totalCapacity := 0
	for _, a := range assignments {
		if a.Vehicle != nil {
			totalCapacity += a.Vehicle.Capacity
		}
	}

	if totalDemand > totalCapacity {
		// Capacity shortage for return
		alert := &model.TransportAlert{
			Type:        model.ALERT_TYPE_CAPACITY_SHORTAGE,
			Severity:    model.ALERT_SEVERITY_HIGH,
			Title:       "Return Capacity Shortage",
			Description: fmt.Sprintf("Route has %d return demand but only %d seats available", totalDemand, totalCapacity),
			RouteID:     &routeID,
			ProgramID:   programID,
		}

		if err := repository.CreateAlert(alert); err != nil {
			log.Printf("Failed to create return capacity alert: %v", err)
		}
	}
}

// AssignReturnVehicle assigns a vehicle for return transport
func AssignReturnVehicle(req model.AssignReturnVehicleRequest, assignedBy userModel.Users) (*model.ReturnVehicleAssignment, error) {
	// Verify return transport data exists — req.ReturnTransportID is the
	// ReturnTransport row's own primary key, not a route ID, so this must
	// look it up by ID (GetReturnTransportByRoute takes a route_id and
	// matched the wrong records, or wrongly rejected valid requests).
	returnData, err := repository.GetReturnTransportByID(req.ReturnTransportID)
	if err != nil || returnData == nil {
		return nil, fmt.Errorf("return transport data not found")
	}

	// Verify vehicle exists
	vehicle, err := repository.GetVehicleByID(req.VehicleID)
	if err != nil {
		return nil, fmt.Errorf("vehicle not found")
	}

	assignment := &model.ReturnVehicleAssignment{
		ReturnTransportID: returnData.ID,
		VehicleID:         req.VehicleID,
		AssignedBy:        assignedBy.ID,
		Status:            "assigned",
	}

	if err := repository.AssignReturnVehicle(assignment); err != nil {
		return nil, err
	}

	// Log the operation
	LogOperation(assignedBy.ID, "assign_return_vehicle", "return_vehicle_assignment", assignment.ID, "",
		fmt.Sprintf("Vehicle %s assigned for return by %s", vehicle.PlateNumber, assignedBy.UserName))

	return assignment, nil
}

// validReturnVehicleStatuses mirrors the DB enum on ReturnVehicleAssignment.Status
// (pkg/transport/model/return_transport.go) — the outbound assignment's
// UpdateVehicleStatusRequest.Validate() constrains its status the same way;
// this return-side path took an untyped string straight from the request
// with no enum check at all.
var validReturnVehicleStatuses = map[string]bool{
	"assigned":         true,
	"return_loading":   true,
	"return_departed":  true,
	"return_completed": true,
}

// UpdateReturnVehicleStatus updates return vehicle status
func UpdateReturnVehicleStatus(assignmentID uint, status string, updatedBy userModel.Users) error {
	if !validReturnVehicleStatuses[status] {
		return fmt.Errorf("invalid return vehicle status: %s", status)
	}

	assignment, err := repository.GetReturnVehicleAssignmentByID(assignmentID)
	if err != nil {
		return err
	}

	if assignment.ReturnTransport != nil && assignment.ReturnTransport.Route != nil && assignment.ReturnTransport.Route.Status == model.ROUTE_STATUS_PAUSED {
		return fmt.Errorf("this route is paused — resume it before updating a return vehicle's status")
	}

	canCorrectBackward := userUsecase.CallerHasRole(updatedBy, userModel.ROLE_ADMIN) ||
		userUsecase.CallerHasRole(updatedBy, userModel.ROLE_TRANSPORT_LEAD)
	if err := validateStatusSequence(model.VehicleAssignmentStatus(assignment.Status), model.VehicleAssignmentStatus(status), canCorrectBackward); err != nil {
		return err
	}

	if err := repository.UpdateReturnVehicleStatus(assignmentID, status); err != nil {
		return err
	}

	// Log the operation
	LogOperation(updatedBy.ID, "update_return_vehicle_status", "return_vehicle_assignment", assignmentID, "",
		fmt.Sprintf("Return vehicle status updated to %s by %s", status, updatedBy.UserName))

	return nil
}

// GetReturnStatus gets the return transport status for a route
func GetReturnStatus(routeID uint) (*model.ReturnStatusView, error) {
	returnData, err := repository.GetReturnTransportByRoute(routeID)
	if err != nil {
		return nil, err
	}

	if returnData == nil {
		return nil, nil
	}

	route, err := repository.GetRouteByID(routeID)
	if err != nil {
		return nil, err
	}

	assignments, err := repository.GetReturnVehicleAssignments(returnData.ID)
	if err != nil {
		return nil, err
	}

	vehicleViews := make([]model.ReturnVehicleView, 0)
	totalCapacity := 0
	for _, a := range assignments {
		if a.Vehicle != nil {
			totalCapacity += a.Vehicle.Capacity
			driverName := ""
			if a.Vehicle.Driver != nil {
				driverName = a.Vehicle.Driver.Firstname + " " + a.Vehicle.Driver.Lastname
			}
			vehicleViews = append(vehicleViews, model.ReturnVehicleView{
				ID:          a.ID,
				VehicleID:   a.VehicleID,
				PlateNumber: a.Vehicle.PlateNumber,
				VehicleType: a.Vehicle.VehicleType,
				Capacity:    a.Vehicle.Capacity,
				DriverName:  driverName,
				Status:      a.Status,
				AssignedAt:  a.AssignedAt,
				CompletedAt: a.CompletedAt,
			})
		}
	}

	totalDemand := returnData.ReturnExpectedCount + returnData.ExtraRidersCount
	submittedByName := ""
	if returnData.SubmittedByUser != nil {
		submittedByName = returnData.SubmittedByUser.Firstname + " " + returnData.SubmittedByUser.Lastname
	}

	return &model.ReturnStatusView{
		RouteID:             routeID,
		RouteName:           route.Name,
		ReturnExpectedCount: returnData.ReturnExpectedCount,
		ExtraRidersCount:    returnData.ExtraRidersCount,
		TotalReturnDemand:   totalDemand,
		AvailableCapacity:   totalCapacity,
		CapacityGap:         totalCapacity - totalDemand,
		SubmittedBy:         submittedByName,
		SubmittedAt:         returnData.SubmittedAt,
		AssignedVehicles:    vehicleViews,
	}, nil
}

// ==================== MESSAGE USE CASES ====================

// notifyRouteMessageTeam tells the sender's whole transport team (the same
// "teammate" definition chat uses - the operation's Lead/Dispatcher/
// Coordinator(s)/Conductor(s) together) that a route message arrived. Any
// route message used to only ever land in the route's own message thread -
// nobody was actually told one arrived unless they happened to already be
// looking at that exact route, regardless of it being marked urgent or a
// vehicle request explicitly claiming to notify dispatchers.
func notifyRouteMessageTeam(message *model.TransportMessage, sender userModel.Users) {
	teammates, err := specialRolesUsecase.GetTeammateUserIds(sender.ID)
	if err != nil {
		log.Printf("transport message %d: looking up teammates for %d failed: %v", message.ID, sender.ID, err)
		return
	}
	title := "New route update"
	if message.Type == model.MESSAGE_TYPE_URGENT {
		title = "Urgent route update"
	}
	body := fmt.Sprintf("%s %s: %s", sender.Firstname, sender.Lastname, message.Content)
	routeID := message.RouteID
	for _, id := range teammates {
		if _, err := notificationsUsecase.CreateNotification(id, notificationsModel.NotifMessage, title, body, "transport_message", &routeID); err != nil {
			log.Printf("transport message %d: notifying user %d failed: %v", message.ID, id, err)
		}
	}
}

// SubmitMessage allows transport personnel to send a message
func SubmitMessage(req model.TransportMessageRequest, sender userModel.Users) (*model.TransportMessage, error) {
	message := &model.TransportMessage{
		RouteID:  req.RouteID,
		SenderID: sender.ID,
		Type:     model.TransportMessageType(req.Type),
		Content:  req.Content,
		IsRead:   false,
	}

	if err := repository.CreateMessage(message); err != nil {
		return nil, err
	}

	// Preload sender for response
	message.Sender = &sender

	notifyRouteMessageTeam(message, sender)

	return message, nil
}

// GetMessages retrieves messages for a route
func GetMessages(routeID uint, limit int) ([]model.TransportMessage, error) {
	return repository.GetMessagesByRoute(routeID, limit)
}

// Helper function
func getDriverName(driver *userModel.Users) string {
	if driver == nil {
		return ""
	}
	return driver.Firstname + " " + driver.Lastname
}

// ==================== VEHICLE REQUEST USE CASES ====================

// CreateVehicleRequest allows a route's coordinator to request vehicles from the dispatcher
func CreateVehicleRequest(req model.CreateVehicleRequestRequest, coordinator userModel.Users) (*model.VehicleRequest, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	coordinatorRoute, err := repository.GetCoordinatorByRoute(req.RouteID)
	if err != nil || coordinatorRoute == nil || coordinatorRoute.CoordinatorID != coordinator.ID {
		return nil, fmt.Errorf("you are not the assigned coordinator for this route")
	}

	request := &model.VehicleRequest{
		RouteID:        req.RouteID,
		CoordinatorID:  coordinator.ID,
		RequestedCount: req.RequestedCount,
		Notes:          req.Notes,
		Status:         model.VEHICLE_REQUEST_PENDING,
	}

	if err := repository.CreateVehicleRequest(request); err != nil {
		return nil, err
	}

	LogOperation(coordinator.ID, "request_vehicles", "vehicle_request", request.ID, "",
		fmt.Sprintf("Coordinator %s requested %d vehicles for route %d", coordinator.UserName, req.RequestedCount, req.RouteID))

	// Notify dispatchers via route message
	dispatcherNote := &model.TransportMessage{
		RouteID:  req.RouteID,
		SenderID: coordinator.ID,
		Type:     model.TransportMessageType("urgent"),
		Content:  fmt.Sprintf("Requesting %d vehicles for this route.", req.RequestedCount),
	}
	if err := repository.CreateMessage(dispatcherNote); err == nil {
		notifyRouteMessageTeam(dispatcherNote, coordinator)
	}

	return request, nil
}

// GetPendingVehicleRequests retrieves all pending vehicle requests for dispatchers to fulfill
func GetPendingVehicleRequests() ([]model.VehicleRequest, error) {
	return repository.GetPendingVehicleRequests(nil)
}

// GetVehicleRequestsByRoute retrieves vehicle requests for a route
func GetVehicleRequestsByRoute(routeID uint) ([]model.VehicleRequest, error) {
	return repository.GetVehicleRequestsByRoute(routeID)
}

// FulfillVehicleRequest allows a dispatcher to send specific vehicles to a coordinator's route
func FulfillVehicleRequest(requestID uint, req model.FulfillVehicleRequestRequest, dispatcher userModel.Users) (*model.VehicleRequest, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	request, err := repository.GetVehicleRequestByID(requestID)
	if err != nil {
		return nil, err
	}

	if request.Status != model.VEHICLE_REQUEST_PENDING {
		return nil, fmt.Errorf("this request has already been %s", request.Status)
	}

	// G5: this used to mark the request "Fulfilled" no matter how many
	// vehicles were actually sent - a 5-vehicle request could be closed out
	// with just 1, with nothing telling the Coordinator they're still short.
	if len(req.VehicleIDs) < request.RequestedCount {
		return nil, fmt.Errorf("this request needs %d vehicles, only %d provided", request.RequestedCount, len(req.VehicleIDs))
	}

	// Validating each vehicle, creating its assignment, and marking the
	// request fulfilled all happen in one transaction — otherwise a bad
	// vehicle ID partway through would leave earlier vehicles assigned while
	// the request stays "pending", letting a dispatcher re-fulfill it and
	// double-assign those same vehicles.
	vehicles, err := repository.FulfillVehicleRequestTx(requestID, request.RouteID, req.VehicleIDs, dispatcher.ID)
	if err != nil {
		return nil, err
	}

	for _, vehicle := range vehicles {
		LogOperation(dispatcher.ID, "assign_vehicle", "vehicle_assignment", vehicle.ID, "",
			fmt.Sprintf("Vehicle %s dispatched to route %d by %s", vehicle.PlateNumber, request.RouteID, dispatcher.UserName))
	}

	LogOperation(dispatcher.ID, "fulfill_vehicle_request", "vehicle_request", requestID, "",
		fmt.Sprintf("Dispatcher %s fulfilled request with %d vehicles", dispatcher.UserName, len(req.VehicleIDs)))

	return repository.GetVehicleRequestByID(requestID)
}

// ==================== CONDUCTOR USE CASES ====================

// AssignConductorToRoute rosters a conductor onto a route — done by the
// Transport Lead, same step as assigning the route's Coordinator. A route
// can carry several conductors, since several vehicles may run it.
func AssignConductorToRoute(routeID uint, req model.AssignRouteConductorRequest, assignedBy userModel.Users) error {
	if err := req.Validate(); err != nil {
		return err
	}

	route, err := repository.GetRouteByID(routeID)
	if err != nil {
		return err
	}

	conductor, err := repository.GetUserByID(req.ConductorID)
	if err != nil {
		return fmt.Errorf("conductor not found")
	}

	program, err := repository.GetProgramByID(route.ProgramID)
	if err != nil {
		return err
	}
	if err := RequireProgramAccess(assignedBy, program.ID); err != nil {
		return err
	}
	added, err := ensureOnProgramTeam(program, req.ConductorID, userModel.ROLE_TRANSPORT_CONDUCTOR, assignedBy,
		"selected user is not a conductor on this transport program")
	if err != nil {
		return err
	}

	if err := repository.AssignConductorToRoute(&model.RouteConductor{
		RouteID:     routeID,
		ConductorID: req.ConductorID,
		AssignedBy:  assignedBy.ID,
		IsActive:    true,
	}); err != nil {
		if added {
			undoProgramTeamAdd(program.ID, req.ConductorID, userModel.ROLE_TRANSPORT_CONDUCTOR)
		}
		return err
	}

	if added {
		LogOperation(assignedBy.ID, "assign_route_conductor", "route", routeID, route.Name,
			fmt.Sprintf("Conductor %s added to the program team and assigned to route %s by %s", conductor.UserName, route.Name, assignedBy.UserName))
		return nil
	}
	LogOperation(assignedBy.ID, "assign_route_conductor", "route", routeID, route.Name,
		fmt.Sprintf("Conductor %s rostered onto route by %s", conductor.UserName, assignedBy.UserName))

	return nil
}

// RemoveConductorFromRoute un-rosters a conductor from a route.
func RemoveConductorFromRoute(routeID, conductorID uint, removedBy userModel.Users) error {
	route, err := repository.GetRouteByID(routeID)
	if err != nil {
		return err
	}

	if err := repository.RemoveConductorFromRoute(routeID, conductorID); err != nil {
		return err
	}

	LogOperation(removedBy.ID, "remove_route_conductor", "route", routeID, route.Name,
		fmt.Sprintf("Conductor removed from route by %s", removedBy.UserName))

	return nil
}

// GetRouteConductors lists everyone currently rostered onto a route.
func GetRouteConductors(routeID uint) ([]model.RouteConductor, error) {
	return repository.GetRouteConductors(routeID)
}

// GetMyConductorRoutes lists the routes the logged-in conductor is currently
// rostered onto, along with the vehicles running each one — what the
// Conductor picks a vehicle to check into from.
func GetMyConductorRoutes(conductorID uint) ([]model.RouteConductor, error) {
	return repository.GetRoutesForConductor(conductorID)
}

// CheckInConductor records that the conductor is now riding a specific
// vehicle on a route they're rostered onto — a self-service action taken on
// boarding, not an assignment made ahead of time by someone else. Checking
// into a different vehicle later automatically clears this one.
func CheckInConductor(assignmentID uint, conductor userModel.Users) error {
	assignment, err := repository.GetVehicleAssignmentByID(assignmentID)
	if err != nil {
		return err
	}

	onRoute, err := repository.IsConductorAssignedToRoute(conductor.ID, assignment.RouteID)
	if err != nil {
		return err
	}
	if !onRoute {
		return fmt.Errorf("you are not rostered onto this route")
	}

	if err := repository.CheckInConductor(assignmentID, conductor.ID); err != nil {
		return err
	}

	vehiclePlate := ""
	if assignment.Vehicle != nil {
		vehiclePlate = assignment.Vehicle.PlateNumber
	}
	LogOperation(conductor.ID, "conductor_checkin", "vehicle_assignment", assignmentID, vehiclePlate,
		fmt.Sprintf("Conductor %s checked into vehicle assignment %d", conductor.UserName, assignmentID))

	return nil
}

// SubmitConductorReport allows the assigned conductor to report movement status and headcount
func SubmitConductorReport(assignmentID uint, req model.ConductorReportRequest, conductor userModel.Users) error {
	if err := req.Validate(); err != nil {
		return err
	}

	assignment, err := repository.GetVehicleAssignmentByID(assignmentID)
	if err != nil {
		return err
	}

	if assignment.ConductorID == nil || *assignment.ConductorID != conductor.ID {
		return fmt.Errorf("you are not the assigned conductor for this vehicle")
	}

	if assignment.Route != nil && assignment.Route.Status == model.ROUTE_STATUS_PAUSED {
		return fmt.Errorf("this route is paused — check with your coordinator before reporting further movement")
	}

	oldStatus := assignment.Status
	newStatus := model.VehicleAssignmentStatus(req.Status)

	// Never allowBackward here — a conductor's own field report shouldn't be
	// able to rewind status; a genuine correction goes through a Transport
	// Lead via UpdateVehicleStatus instead.
	if err := validateStatusSequence(oldStatus, newStatus, false); err != nil {
		return err
	}

	if err := repository.UpdateConductorReport(assignmentID, newStatus, req.Headcount, req.Notes); err != nil {
		return err
	}

	statusLog := &model.VehicleStatusLog{
		AssignmentID: assignmentID,
		OldStatus:    oldStatus,
		NewStatus:    newStatus,
		ChangedBy:    conductor.ID,
		Notes:        req.Notes,
	}
	repository.LogVehicleStatusChange(statusLog)

	headcountStr := ""
	if req.Headcount != nil {
		headcountStr = fmt.Sprintf(", headcount %d", *req.Headcount)
	}
	LogOperation(conductor.ID, "conductor_report", "vehicle_assignment", assignmentID, "",
		fmt.Sprintf("Conductor %s reported status %s%s", conductor.UserName, newStatus, headcountStr))

	return nil
}

// GetMyConductorAssignments retrieves the vehicle assignments for the logged-in conductor
func GetMyConductorAssignments(conductorID uint) ([]model.VehicleAssignment, error) {
	return repository.GetVehicleAssignmentsByConductor(conductorID)
}
