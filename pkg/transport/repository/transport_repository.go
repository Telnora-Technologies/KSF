package repository

import (
	"errors"
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/transport/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ==================== PROGRAM REPOSITORY ====================

// CreateProgram creates a new transport program
func CreateProgram(program *model.TransportProgram) error {
	db := database.GetDB()
	if err := db.Create(program).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetProgramByID retrieves a program by ID
func GetProgramByID(id uint) (*model.TransportProgram, error) {
	db := database.GetDB()
	var program model.TransportProgram
	if err := db.Preload(clause.Associations).First(&program, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("program not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &program, nil
}

// GetAllPrograms retrieves all programs with optional filters
func GetAllPrograms(status string, page, limit int) ([]model.TransportProgram, int64, error) {
	db := database.GetDB()
	var programs []model.TransportProgram
	var total int64

	query := db.Model(&model.TransportProgram{})
	if status != "" {
		query = query.Where("status = ?", status)
	}

	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	offset := (page - 1) * limit
	if err := query.Preload(clause.Associations).
		Order("created_at DESC").
		Limit(limit).
		Offset(offset).
		Find(&programs).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	return programs, total, nil
}

// UpdateProgram updates a program
func UpdateProgram(id uint, updates map[string]interface{}) error {
	db := database.GetDB()
	if err := db.Model(&model.TransportProgram{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// UpdateProgramStatus updates program status
func UpdateProgramStatus(id uint, status model.ProgramStatus) error {
	db := database.GetDB()
	updates := map[string]interface{}{
		"status": status,
	}
	if err := db.Model(&model.TransportProgram{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// DeleteProgram soft deletes a program
func DeleteProgram(id uint) error {
	db := database.GetDB()
	if err := db.Delete(&model.TransportProgram{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetProgramOverviewMetrics calculates dashboard metrics for a program
func GetProgramOverviewMetrics(programID uint) (*model.ProgramOverviewMetrics, error) {
	db := database.GetDB()

	var metrics model.ProgramOverviewMetrics

	// Get program basic info
	var program model.TransportProgram
	if err := db.First(&program, programID).Error; err != nil {
		return nil, err
	}

	metrics.ProgramID = programID
	metrics.ProgramName = program.Name
	metrics.Status = string(program.Status)

	// Count total routes
	var totalRoutes int64
	db.Model(&model.TransportRoute{}).Where("program_id = ?", programID).Count(&totalRoutes)
	metrics.TotalRoutes = totalRoutes

	// Sum expected attendance
	var totalExpected int64
	db.Model(&model.TransportRoute{}).Where("program_id = ?", programID).Select("COALESCE(SUM(expected_attendance), 0)").Scan(&totalExpected)
	metrics.TotalExpectedAttendance = totalExpected

	// Get latest confirmed attendance from data logs
	var totalConfirmed int64
	subQuery := db.Model(&model.RouteDataLog{}).
		Select("route_id, MAX(created_at) as max_created").
		Group("route_id")

	db.Model(&model.RouteDataLog{}).
		Joins("JOIN (?) as latest ON route_data_logs.route_id = latest.route_id AND route_data_logs.created_at = latest.max_created", subQuery).
		Joins("JOIN transport_routes ON route_data_logs.route_id = transport_routes.id").
		Where("transport_routes.program_id = ?", programID).
		Select("COALESCE(SUM(route_data_logs.confirmed_live_count), 0)").
		Scan(&totalConfirmed)
	metrics.TotalConfirmedAttendance = totalConfirmed

	// Sum seats assigned
	var totalSeats int64
	db.Model(&model.VehicleAssignment{}).
		Joins("JOIN transport_vehicles ON vehicle_assignments.vehicle_id = transport_vehicles.id").
		Joins("JOIN transport_routes ON vehicle_assignments.route_id = transport_routes.id").
		Where("transport_routes.program_id = ? AND vehicle_assignments.is_return_trip = ?", programID, false).
		Select("COALESCE(SUM(transport_vehicles.capacity), 0)").
		Scan(&totalSeats)
	metrics.TotalSeatsAssigned = totalSeats

	// Calculate coverage percentage
	if totalExpected > 0 {
		metrics.CoveragePercentage = float64(totalConfirmed) / float64(totalExpected) * 100
	}

	// Count active vehicles
	var activeVehicles int64
	db.Model(&model.VehicleAssignment{}).
		Joins("JOIN transport_routes ON vehicle_assignments.route_id = transport_routes.id").
		Where("transport_routes.program_id = ? AND vehicle_assignments.status NOT IN (?)", programID, []string{"return_completed"}).
		Count(&activeVehicles)
	metrics.ActiveVehicles = activeVehicles

	// RoutesRequiringAction is deliberately left at 0 here and filled in by
	// usecase.GetProgramOverview instead: TransportRoute.CapacityGap is a
	// calculated, not persisted, field (`gorm:"-"`), so a SQL filter against
	// it here would silently match nothing - the usecase layer already has
	// the correct, working way to compute it per route.

	// Count open alerts
	var openAlerts int64
	db.Model(&model.TransportAlert{}).Where("program_id = ? AND is_resolved = ?", programID, false).Count(&openAlerts)
	metrics.OpenAlerts = openAlerts

	return &metrics, nil
}

// ==================== ROUTE REPOSITORY ====================

// CreateRoute creates a new transport route
func CreateRoute(route *model.TransportRoute) error {
	db := database.GetDB()
	if err := db.Create(route).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetRouteByID retrieves a route by ID with all associations
func GetRouteByID(id uint) (*model.TransportRoute, error) {
	db := database.GetDB()
	var route model.TransportRoute
	if err := db.Preload(clause.Associations).First(&route, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("route not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &route, nil
}

// GetRoutesByProgram retrieves all routes for a program
func GetRoutesByProgram(programID uint) ([]model.TransportRoute, error) {
	db := database.GetDB()
	var routes []model.TransportRoute
	if err := db.Preload(clause.Associations).Where("program_id = ?", programID).Find(&routes).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return routes, nil
}

// GetAllRoutes retrieves all routes with pagination
func GetAllRoutes(page, limit int) ([]model.TransportRoute, int64, error) {
	db := database.GetDB()
	var routes []model.TransportRoute
	var total int64

	if err := db.Model(&model.TransportRoute{}).Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	offset := (page - 1) * limit
	if err := db.Preload(clause.Associations).
		Order("created_at DESC").
		Limit(limit).
		Offset(offset).
		Find(&routes).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	return routes, total, nil
}

// UpdateRoute updates a route
func UpdateRoute(id uint, updates map[string]interface{}) error {
	db := database.GetDB()
	if err := db.Model(&model.TransportRoute{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// UpdateRouteStatus updates route status
func UpdateRouteStatus(id uint, status model.RouteStatus) error {
	db := database.GetDB()
	updates := map[string]interface{}{
		"status":           status,
		"last_update_time": time.Now(),
	}
	if err := db.Model(&model.TransportRoute{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// PauseRoute marks a route paused, remembering the status to resume to.
func PauseRoute(id uint, previousStatus model.RouteStatus, reason string) error {
	db := database.GetDB()
	updates := map[string]interface{}{
		"status":             model.ROUTE_STATUS_PAUSED,
		"paused_from_status": previousStatus,
		"pause_reason":       reason,
		"last_update_time":   time.Now(),
	}
	if err := db.Model(&model.TransportRoute{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// ResumeRoute restores a paused route to the given status and clears the
// pause bookkeeping.
func ResumeRoute(id uint, resumeStatus model.RouteStatus) error {
	db := database.GetDB()
	updates := map[string]interface{}{
		"status":              resumeStatus,
		"paused_from_status":  nil,
		"pause_reason":        "",
		"last_update_time":    time.Now(),
	}
	if err := db.Model(&model.TransportRoute{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// DeleteRoute soft deletes a route
func DeleteRoute(id uint) error {
	db := database.GetDB()
	if err := db.Delete(&model.TransportRoute{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// ==================== COORDINATOR REPOSITORY ====================

// AssignCoordinator assigns a coordinator to a route
func AssignCoordinator(assignment *model.RouteCoordinator) error {
	db := database.GetDB()

	// Check if route already has a coordinator
	var existing model.RouteCoordinator
	result := db.Where("route_id = ? AND is_active = ?", assignment.RouteID, true).First(&existing)

	if result.Error == nil {
		// Update existing assignment
		existing.CoordinatorID = assignment.CoordinatorID
		existing.AssignedBy = assignment.AssignedBy
		if err := db.Save(&existing).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	}

	// Create new assignment
	if err := db.Create(assignment).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// RemoveCoordinator deactivates a coordinator assignment
func RemoveCoordinator(routeID uint) error {
	db := database.GetDB()
	if err := db.Model(&model.RouteCoordinator{}).
		Where("route_id = ?", routeID).
		Update("is_active", false).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetCoordinatorByRoute gets the coordinator for a route
func GetCoordinatorByRoute(routeID uint) (*model.RouteCoordinator, error) {
	db := database.GetDB()
	var coordinator model.RouteCoordinator
	if err := db.Preload(clause.Associations).
		Where("route_id = ? AND is_active = ?", routeID, true).
		First(&coordinator).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return &coordinator, nil
}

// GetRouteByCoordinator gets the route assigned to a coordinator
func GetRouteByCoordinator(coordinatorID uint) (*model.TransportRoute, error) {
	db := database.GetDB()
	var assignment model.RouteCoordinator
	if err := db.Preload("Route.Program").
		Where("coordinator_id = ? AND is_active = ?", coordinatorID, true).
		First(&assignment).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return assignment.Route, nil
}

// ==================== VEHICLE REPOSITORY ====================

// CreateVehicle creates a new transport vehicle
func CreateVehicle(vehicle *model.TransportVehicle) error {
	db := database.GetDB()
	if err := db.Create(vehicle).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetVehicleByID retrieves a vehicle by ID
func GetVehicleByID(id uint) (*model.TransportVehicle, error) {
	db := database.GetDB()
	var vehicle model.TransportVehicle
	if err := db.Preload(clause.Associations).First(&vehicle, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("vehicle not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &vehicle, nil
}

// GetAllVehicles retrieves all vehicles
func GetAllVehicles(page, limit int, isActive *bool) ([]model.TransportVehicle, int64, error) {
	db := database.GetDB()
	var vehicles []model.TransportVehicle
	var total int64

	query := db.Model(&model.TransportVehicle{})
	if isActive != nil {
		query = query.Where("is_active = ?", *isActive)
	}

	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	offset := (page - 1) * limit
	if err := query.Preload(clause.Associations).
		Order("created_at DESC").
		Limit(limit).
		Offset(offset).
		Find(&vehicles).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	return vehicles, total, nil
}

// UpdateVehicle updates a vehicle
func UpdateVehicle(id uint, updates map[string]interface{}) error {
	db := database.GetDB()
	if err := db.Model(&model.TransportVehicle{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// DeleteVehicle soft deletes a vehicle
func DeleteVehicle(id uint) error {
	db := database.GetDB()
	if err := db.Delete(&model.TransportVehicle{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetVehicleAssignmentHistory retrieves assignment history for a vehicle
func GetVehicleAssignmentHistory(vehicleID uint) ([]model.VehicleAssignment, error) {
	db := database.GetDB()
	var assignments []model.VehicleAssignment
	if err := db.Preload("Route.Program").
		Where("vehicle_id = ?", vehicleID).
		Order("created_at DESC").
		Find(&assignments).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return assignments, nil
}

// ==================== VEHICLE ASSIGNMENT REPOSITORY ====================

// AssignVehicle assigns a vehicle to a route. Locks the vehicle's own row for
// the duration of the check + create so two concurrent assignments for the
// same vehicle can't both see "no active assignment" and both commit — a
// plain conflict-check-then-create leaves exactly that race window open
// (the same class of bug already fixed for personnel double-booking via
// lockPersonnelRow in pkg/shifts/usecase).
//
// A vehicle already on another route (any status short of return_completed)
// blocks a new assignment — unless that other assignment's route has
// already completed (a stale leftover row that would otherwise strand the
// vehicle forever), or the new assignment is the opposite leg (pickup vs.
// return) of the *same* route, which is a legitimate, intentional case
// (see the "This is a return trip assignment" option in the admin panel).
func AssignVehicle(assignment *model.VehicleAssignment, plateNumber string) error {
	db := database.GetDB()
	return db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&model.TransportVehicle{}, assignment.VehicleID).Error; err != nil {
			return exception.HandleDBError(err)
		}

		var active []model.VehicleAssignment
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Preload("Route").
			Where("vehicle_id = ? AND status != ?", assignment.VehicleID, model.VEHICLE_STATUS_RETURN_COMPLETED).
			Find(&active).Error; err != nil {
			return exception.HandleDBError(err)
		}

		for _, a := range active {
			if a.Route != nil && a.Route.Status == model.ROUTE_STATUS_COMPLETED {
				continue
			}
			if a.RouteID == assignment.RouteID {
				if a.IsReturnTrip == assignment.IsReturnTrip {
					return fmt.Errorf("vehicle %s is already assigned to this route (status: %s)", plateNumber, a.Status)
				}
				continue
			}
			return fmt.Errorf("vehicle %s is already assigned to another route (status: %s) — remove it from that route first", plateNumber, a.Status)
		}

		if err := tx.Create(assignment).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	})
}

// GetVehicleAssignmentByID retrieves an assignment by ID
func GetVehicleAssignmentByID(id uint) (*model.VehicleAssignment, error) {
	db := database.GetDB()
	var assignment model.VehicleAssignment
	if err := db.Preload(clause.Associations).First(&assignment, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("vehicle assignment not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &assignment, nil
}

// GetVehicleAssignmentsByRoute retrieves all vehicle assignments for a route
func GetVehicleAssignmentsByRoute(routeID uint, isReturnTrip bool) ([]model.VehicleAssignment, error) {
	db := database.GetDB()
	var assignments []model.VehicleAssignment
	if err := db.Preload(clause.Associations).
		Where("route_id = ? AND is_return_trip = ?", routeID, isReturnTrip).
		Find(&assignments).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return assignments, nil
}

// GetVehicleAssignmentsByProgram retrieves every vehicle assignment across
// every route in a program — the real vehicle-to-route mapping the fleet
// overview needs, instead of guessing by array position.
func GetVehicleAssignmentsByProgram(programID uint) ([]model.VehicleAssignment, error) {
	db := database.GetDB()
	var assignments []model.VehicleAssignment
	if err := db.Preload(clause.Associations).
		Select("vehicle_assignments.*").
		Joins("JOIN transport_routes ON transport_routes.id = vehicle_assignments.route_id").
		Where("transport_routes.program_id = ?", programID).
		Find(&assignments).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return assignments, nil
}

// UpdateVehicleAssignmentStatus updates the status of a vehicle assignment
func UpdateVehicleAssignmentStatus(id uint, status model.VehicleAssignmentStatus, notes string) error {
	db := database.GetDB()
	updates := map[string]interface{}{
		"status": status,
	}
	if notes != "" {
		updates["notes"] = notes
	}
	if err := db.Model(&model.VehicleAssignment{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// RemoveVehicleAssignment removes a vehicle assignment
func RemoveVehicleAssignment(id uint) error {
	db := database.GetDB()
	if err := db.Delete(&model.VehicleAssignment{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// LogVehicleStatusChange logs a vehicle status change
func LogVehicleStatusChange(log *model.VehicleStatusLog) error {
	db := database.GetDB()
	if err := db.Create(log).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// ==================== ROUTE DATA LOG REPOSITORY ====================

// CreateRouteDataLog creates a new data log entry
func CreateRouteDataLog(log *model.RouteDataLog) error {
	db := database.GetDB()
	if err := db.Create(log).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetRouteDataLogs retrieves all data logs for a route
func GetRouteDataLogs(routeID uint, limit int) ([]model.RouteDataLog, error) {
	db := database.GetDB()
	var logs []model.RouteDataLog
	if err := db.Preload(clause.Associations).
		Where("route_id = ?", routeID).
		Order("created_at DESC").
		Limit(limit).
		Find(&logs).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return logs, nil
}

// GetLatestRouteData gets the latest data submission for a route
func GetLatestRouteData(routeID uint) (*model.RouteDataLog, error) {
	db := database.GetDB()
	var log model.RouteDataLog
	if err := db.Where("route_id = ?", routeID).
		Order("created_at DESC").
		First(&log).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return &log, nil
}

// GetLatestCoordinatorSubmissionData gets the latest coordinator submission with coordinator name
func GetLatestCoordinatorSubmissionData(routeID uint) (*model.CoordinatorSubmissionData, error) {
	db := database.GetDB()
	var result struct {
		CoordinatorID   uint
		CoordinatorName string
		ConfirmedCount  int
		SubmittedAt     time.Time
	}

	// Query with JOIN to get coordinator name in single query
	if err := db.Table("route_data_logs rdl").
		Select(
			"rdl.coordinator_id, "+
				"CONCAT(u.firstname, ' ', u.lastname) as coordinator_name, "+
				"rdl.confirmed_live_count as confirmed_count, "+
				"rdl.created_at as submitted_at",
		).
		Joins("JOIN users u ON rdl.coordinator_id = u.id").
		Where("rdl.route_id = ?", routeID).
		Order("rdl.created_at DESC").
		First(&result).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}

	return &model.CoordinatorSubmissionData{
		CoordinatorID:   result.CoordinatorID,
		CoordinatorName: result.CoordinatorName,
		ConfirmedCount:  result.ConfirmedCount,
		SubmittedAt:     result.SubmittedAt,
	}, nil
}

// ==================== ALERT REPOSITORY ====================

// CreateAlert creates a new transport alert
func CreateAlert(alert *model.TransportAlert) error {
	db := database.GetDB()
	if err := db.Create(alert).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetAlertByID retrieves an alert by ID
func GetAlertByID(id uint) (*model.TransportAlert, error) {
	db := database.GetDB()
	var alert model.TransportAlert
	if err := db.Preload(clause.Associations).First(&alert, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("alert not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &alert, nil
}

// GetAlertsByProgram retrieves alerts for a program
func GetAlertsByProgram(programID uint, isResolved *bool, severity string, page, limit int) ([]model.TransportAlert, int64, error) {
	db := database.GetDB()
	var alerts []model.TransportAlert
	var total int64

	query := db.Model(&model.TransportAlert{}).Where("program_id = ?", programID)
	if isResolved != nil {
		query = query.Where("is_resolved = ?", *isResolved)
	}
	if severity != "" {
		query = query.Where("severity = ?", severity)
	}

	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	offset := (page - 1) * limit
	if err := query.Preload(clause.Associations).
		Order("created_at DESC").
		Limit(limit).
		Offset(offset).
		Find(&alerts).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	return alerts, total, nil
}

// ResolveAlert resolves an alert
func ResolveAlert(id uint, resolvedBy uint, notes string) error {
	db := database.GetDB()
	now := time.Now()
	updates := map[string]interface{}{
		"status":           model.ALERT_STATUS_RESOLVED,
		"is_resolved":      true,
		"resolved_at":      &now,
		"resolved_by":      resolvedBy,
		"resolution_notes": notes,
	}
	if err := db.Model(&model.TransportAlert{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// MarkAlertInProgress records that someone has started working an alert —
// previously there was nowhere to persist this, so the "In Progress" button
// silently called ResolveAlert instead.
func MarkAlertInProgress(id uint, actorId uint) error {
	db := database.GetDB()
	now := time.Now()
	updates := map[string]interface{}{
		"status":         model.ALERT_STATUS_IN_PROGRESS,
		"in_progress_at": &now,
		"in_progress_by": actorId,
	}
	if err := db.Model(&model.TransportAlert{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// EscalateAlert records that an alert was escalated to the transport lead —
// previously this state was never persisted, only logged.
func EscalateAlert(id uint, actorId uint) error {
	db := database.GetDB()
	now := time.Now()
	updates := map[string]interface{}{
		"status":       model.ALERT_STATUS_ESCALATED,
		"escalated_at": &now,
		"escalated_by": actorId,
	}
	if err := db.Model(&model.TransportAlert{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// CountActiveAlerts counts active alerts for a program
func CountActiveAlerts(programID uint) (int64, error) {
	db := database.GetDB()
	var count int64
	if err := db.Model(&model.TransportAlert{}).
		Where("program_id = ? AND is_resolved = ?", programID, false).
		Count(&count).Error; err != nil {
		return 0, exception.HandleDBError(err)
	}
	return count, nil
}

// ==================== OPERATIONS LOG REPOSITORY ====================

// LogOperation logs a transport operation
func LogOperation(log *model.TransportOperationsLog) error {
	db := database.GetDB()
	if err := db.Create(log).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetOperationsLogs retrieves operation logs with filters
func GetOperationsLogs(entityType string, entityID uint, page, limit int) ([]model.TransportOperationsLog, int64, error) {
	db := database.GetDB()
	var logs []model.TransportOperationsLog
	var total int64

	query := db.Model(&model.TransportOperationsLog{})
	if entityType != "" {
		query = query.Where("entity_type = ?", entityType)
	}
	if entityID > 0 {
		query = query.Where("entity_id = ?", entityID)
	}

	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	offset := (page - 1) * limit
	if err := query.Preload("User").
		Order("created_at DESC").
		Limit(limit).
		Offset(offset).
		Find(&logs).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	return logs, total, nil
}

// ==================== SHIFT REPOSITORY ====================

// CreateShift creates a new transport shift
func CreateShift(shift *model.TransportShift) error {
	db := database.GetDB()
	if err := db.Create(shift).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetShiftByID retrieves a shift by ID
func GetShiftByID(id uint) (*model.TransportShift, error) {
	db := database.GetDB()
	var shift model.TransportShift
	if err := db.Preload(clause.Associations).First(&shift, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("shift not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &shift, nil
}

// GetShiftsByProgram retrieves shifts for a program
func GetShiftsByProgram(programID uint, page, limit int) ([]model.TransportShift, int64, error) {
	db := database.GetDB()
	var shifts []model.TransportShift
	var total int64

	query := db.Model(&model.TransportShift{}).Where("program_id = ?", programID)
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	offset := (page - 1) * limit
	if err := query.Preload(clause.Associations).
		Order("start_time ASC").
		Limit(limit).
		Offset(offset).
		Find(&shifts).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	return shifts, total, nil
}

// GetShiftsByUser retrieves shifts for a user
func GetShiftsByUser(userID uint, page, limit int) ([]model.TransportShift, int64, error) {
	db := database.GetDB()
	var shifts []model.TransportShift
	var total int64

	query := db.Model(&model.TransportShift{}).Where("user_id = ?", userID)
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	offset := (page - 1) * limit
	if err := query.Preload(clause.Associations).
		Order("start_time DESC").
		Limit(limit).
		Offset(offset).
		Find(&shifts).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	return shifts, total, nil
}

// UpdateShift updates a shift
func UpdateShift(id uint, updates map[string]interface{}) error {
	db := database.GetDB()
	if err := db.Model(&model.TransportShift{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// CheckInOut updates check-in/check-out time
func CheckInOut(id uint, action string) error {
	db := database.GetDB()
	now := time.Now()
	updates := map[string]interface{}{}

	if action == "check_in" {
		updates["check_in_time"] = &now
	} else if action == "check_out" {
		updates["check_out_time"] = &now
	}

	if err := db.Model(&model.TransportShift{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// DeleteShift deletes a shift
func DeleteShift(id uint) error {
	db := database.GetDB()
	if err := db.Delete(&model.TransportShift{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// ==================== SHIFT HANDOVER REPOSITORY ====================

// CreateShiftHandover creates a new handover note
func CreateShiftHandover(handover *model.ShiftHandover) error {
	db := database.GetDB()
	if err := db.Create(handover).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetShiftHandoverByID retrieves a handover by ID
func GetShiftHandoverByID(id uint) (*model.ShiftHandover, error) {
	db := database.GetDB()
	var handover model.ShiftHandover
	if err := db.Preload(clause.Associations).First(&handover, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("handover not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &handover, nil
}

// GetShiftHandoversByProgram retrieves every handover for a program, newest
// first — the overview a lead/dispatcher sees.
func GetShiftHandoversByProgram(programID uint) ([]model.ShiftHandover, error) {
	db := database.GetDB()
	var handovers []model.ShiftHandover
	if err := db.Preload(clause.Associations).
		Where("program_id = ?", programID).
		Order("created_at DESC").
		Find(&handovers).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return handovers, nil
}

// GetIncomingShiftHandovers retrieves the handovers addressed to a specific
// person — what they need to read when picking up a shift. onlyPending
// restricts to the ones they haven't acknowledged yet.
func GetIncomingShiftHandovers(userID uint, onlyPending bool) ([]model.ShiftHandover, error) {
	db := database.GetDB()
	var handovers []model.ShiftHandover
	query := db.Preload(clause.Associations).Where("to_user_id = ?", userID)
	if onlyPending {
		query = query.Where("status = ?", model.SHIFT_HANDOVER_PENDING)
	}
	if err := query.Order("created_at DESC").Find(&handovers).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return handovers, nil
}

// AcknowledgeShiftHandover marks a handover as read by the incoming person.
func AcknowledgeShiftHandover(id uint, acknowledgedBy uint) error {
	db := database.GetDB()
	now := time.Now()
	updates := map[string]interface{}{
		"status":          model.SHIFT_HANDOVER_ACKNOWLEDGED,
		"acknowledged_at": &now,
		"acknowledged_by": acknowledgedBy,
	}
	if err := db.Model(&model.ShiftHandover{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// ==================== RETURN TRANSPORT REPOSITORY ====================

// CreateReturnTransport creates return transport data
func CreateReturnTransport(data *model.ReturnTransport) error {
	db := database.GetDB()

	// Check if return data already exists for this route
	var existing model.ReturnTransport
	result := db.Where("route_id = ? AND is_active = ?", data.RouteID, true).First(&existing)

	if result.Error == nil {
		// Update existing
		existing.ReturnExpectedCount = data.ReturnExpectedCount
		existing.ExtraRidersCount = data.ExtraRidersCount
		existing.Notes = data.Notes
		existing.SubmittedBy = data.SubmittedBy
		existing.SubmittedAt = data.SubmittedAt
		if err := db.Save(&existing).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	}

	// Create new
	if err := db.Create(data).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetReturnTransportByRoute retrieves return transport data for a route
func GetReturnTransportByRoute(routeID uint) (*model.ReturnTransport, error) {
	db := database.GetDB()
	var data model.ReturnTransport
	if err := db.Preload(clause.Associations).
		Where("route_id = ? AND is_active = ?", routeID, true).
		First(&data).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return &data, nil
}

// GetReturnTransportByID retrieves return transport data by its own primary
// key — distinct from GetReturnTransportByRoute, which looks up by route_id.
func GetReturnTransportByID(id uint) (*model.ReturnTransport, error) {
	db := database.GetDB()
	var data model.ReturnTransport
	if err := db.Preload(clause.Associations).First(&data, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}
	return &data, nil
}

// AssignReturnVehicle assigns a vehicle for return transport
func AssignReturnVehicle(assignment *model.ReturnVehicleAssignment) error {
	db := database.GetDB()
	if err := db.Create(assignment).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetReturnVehicleAssignments retrieves return vehicle assignments
func GetReturnVehicleAssignments(returnTransportID uint) ([]model.ReturnVehicleAssignment, error) {
	db := database.GetDB()
	var assignments []model.ReturnVehicleAssignment
	if err := db.Preload(clause.Associations).
		Where("return_transport_id = ?", returnTransportID).
		Find(&assignments).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return assignments, nil
}

// GetReturnVehicleAssignmentByID fetches a single return-vehicle assignment.
// Preload(clause.Associations) only reaches one level deep, so the parent
// route (needed to check whether it's paused) is preloaded explicitly via
// the ReturnTransport -> Route chain.
func GetReturnVehicleAssignmentByID(id uint) (*model.ReturnVehicleAssignment, error) {
	db := database.GetDB()
	var assignment model.ReturnVehicleAssignment
	err := db.Preload(clause.Associations).Preload("ReturnTransport.Route").First(&assignment, id)
	if err.Error != nil {
		return nil, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return nil, fmt.Errorf("return vehicle assignment not found")
	}
	return &assignment, nil
}

// UpdateReturnVehicleStatus updates return vehicle status
func UpdateReturnVehicleStatus(id uint, status string) error {
	db := database.GetDB()
	updates := map[string]interface{}{
		"status": status,
	}

	if status == "return_completed" {
		now := time.Now()
		updates["completed_at"] = &now
	}

	if err := db.Model(&model.ReturnVehicleAssignment{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// RemoveReturnVehicleAssignment removes a return vehicle assignment
func RemoveReturnVehicleAssignment(id uint) error {
	db := database.GetDB()
	if err := db.Delete(&model.ReturnVehicleAssignment{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetCoordinatorRouteView gets the route view for a coordinator
func GetCoordinatorRouteView(coordinatorID uint) (*model.CoordinatorRouteView, error) {
	db := database.GetDB()

	// Get the coordinator's assignment
	var assignment model.RouteCoordinator
	if err := db.Preload("Route.Program").
		Where("coordinator_id = ? AND is_active = ?", coordinatorID, true).
		First(&assignment).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, exception.HandleDBError(err)
	}

	if assignment.Route == nil {
		return nil, nil
	}

	// Get latest data submission
	var latestLog model.RouteDataLog
	latestResult := db.Where("route_id = ?", assignment.RouteID).
		Order("created_at DESC").
		First(&latestLog)

	view := &model.CoordinatorRouteView{
		RouteID:             assignment.RouteID,
		RouteName:           assignment.Route.Name,
		MeetingPointAddress: assignment.Route.MeetingPointAddress,
		MeetingPointLat:     assignment.Route.MeetingPointLat,
		MeetingPointLng:     assignment.Route.MeetingPointLng,
		PickupTimeWindow:    assignment.Route.PickupTimeWindow,
		ExpectedAttendance:  assignment.Route.ExpectedAttendance,
		ProgramName:         assignment.Route.Program.Name,
		VenueName:           assignment.Route.Program.VenueName,
		VenueAddress:        assignment.Route.Program.VenueAddress,
		ProgramStatus:       string(assignment.Route.Program.Status),
		RouteStatus:         string(assignment.Route.Status),
	}

	if latestResult.Error == nil {
		view.LastSubmittedCount = latestLog.ConfirmedLiveCount
		view.LastSubmittedAt = &latestLog.CreatedAt
	}

	return view, nil
}

// GetUserByID retrieves a user by ID (helper function)
func GetUserByID(userID uint) (*userModel.Users, error) {
	db := database.GetDB()
	var user userModel.Users
	if err := db.First(&user, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("user not found")
		}
		return nil, exception.HandleDBError(err)
	}
	if err := user.GetRoles(); err != nil {
		return nil, exception.HandleDBError(err)
	}
	return &user, nil
}

// HasCoordinatorSubmittedRecently checks if coordinator has submitted data in last X minutes
func HasCoordinatorSubmittedRecently(routeID uint, minutes int) (bool, error) {
	db := database.GetDB()
	cutoff := time.Now().Add(-time.Duration(minutes) * time.Minute)

	var count int64
	if err := db.Model(&model.RouteDataLog{}).
		Where("route_id = ? AND created_at > ?", routeID, cutoff).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}

	return count > 0, nil
}

// ==================== MESSAGE REPOSITORY ====================

// CreateMessage creates a new transport message
func CreateMessage(message *model.TransportMessage) error {
	db := database.GetDB()
	if err := db.Create(message).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetMessagesByRoute retrieves messages for a specific route
func GetMessagesByRoute(routeID uint, limit int) ([]model.TransportMessage, error) {
	db := database.GetDB()
	var messages []model.TransportMessage
	if err := db.Preload("Sender").
		Where("route_id = ?", routeID).
		Order("created_at DESC").
		Limit(limit).
		Find(&messages).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return messages, nil
}

// MarkMessagesAsRead marks all messages for a route as read
func MarkMessagesAsRead(routeID uint) error {
	db := database.GetDB()
	if err := db.Model(&model.TransportMessage{}).
		Where("route_id = ? AND is_read = ?", routeID, false).
		Update("is_read", true).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// ==================== VEHICLE REQUEST REPOSITORY ====================

// CreateVehicleRequest creates a new coordinator vehicle request
func CreateVehicleRequest(request *model.VehicleRequest) error {
	db := database.GetDB()
	if err := db.Create(request).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetVehicleRequestByID retrieves a vehicle request by ID
func GetVehicleRequestByID(id uint) (*model.VehicleRequest, error) {
	db := database.GetDB()
	var request model.VehicleRequest
	if err := db.Preload(clause.Associations).First(&request, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("vehicle request not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &request, nil
}

// GetVehicleRequestsByRoute retrieves vehicle requests for a route
func GetVehicleRequestsByRoute(routeID uint) ([]model.VehicleRequest, error) {
	db := database.GetDB()
	var requests []model.VehicleRequest
	if err := db.Preload(clause.Associations).
		Where("route_id = ?", routeID).
		Order("created_at DESC").
		Find(&requests).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return requests, nil
}

// FulfillVehicleRequestTx atomically validates every requested vehicle
// exists, creates a VehicleAssignment for each, and marks the request
// fulfilled — all in one transaction, so a bad vehicle ID partway through a
// multi-vehicle request can't leave earlier vehicles assigned while the
// request itself stays stuck at "pending" (which would let a dispatcher
// re-fulfill it and double-assign those same vehicles).
func FulfillVehicleRequestTx(requestId, routeId uint, vehicleIds []uint, dispatcherId uint) ([]model.TransportVehicle, error) {
	db := database.GetDB()
	var vehicles []model.TransportVehicle

	err := db.Transaction(func(tx *gorm.DB) error {
		for _, vehicleId := range vehicleIds {
			var vehicle model.TransportVehicle
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&vehicle, vehicleId).Error; err != nil {
				return fmt.Errorf("vehicle %d not found", vehicleId)
			}
			vehicles = append(vehicles, vehicle)

			// G5: this used to create the assignment with no check at all -
			// AssignVehicle (the Transport Lead's own single-vehicle assign
			// path, right above) already correctly refuses a vehicle that's
			// still actively on another route, but this separate path,
			// used by a Dispatcher's "Fulfill" action, skipped that check
			// entirely and could double-book the same vehicle onto two
			// routes at once. Same check, same row-locking, here too.
			var active []model.VehicleAssignment
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
				Preload("Route").
				Where("vehicle_id = ? AND status != ?", vehicleId, model.VEHICLE_STATUS_RETURN_COMPLETED).
				Find(&active).Error; err != nil {
				return exception.HandleDBError(err)
			}
			for _, a := range active {
				if a.Route != nil && a.Route.Status == model.ROUTE_STATUS_COMPLETED {
					continue
				}
				if a.RouteID == routeId {
					continue
				}
				return fmt.Errorf("vehicle %s is already assigned to another route (status: %s) — remove it from that route first", vehicle.PlateNumber, a.Status)
			}

			assignment := &model.VehicleAssignment{
				RouteID:    routeId,
				VehicleID:  vehicleId,
				AssignedBy: dispatcherId,
				Status:     model.VEHICLE_STATUS_ASSIGNED,
			}
			if err := tx.Create(assignment).Error; err != nil {
				return exception.HandleDBError(err)
			}
		}

		now := time.Now()
		updates := map[string]interface{}{
			"status":          model.VEHICLE_REQUEST_FULFILLED,
			"fulfilled_by":    dispatcherId,
			"fulfilled_at":    &now,
			"fulfilled_count": len(vehicleIds),
		}
		if err := tx.Model(&model.VehicleRequest{}).Where("id = ?", requestId).Updates(updates).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return vehicles, nil
}

// GetPendingVehicleRequests retrieves all pending vehicle requests (for dispatchers)
func GetPendingVehicleRequests() ([]model.VehicleRequest, error) {
	db := database.GetDB()
	var requests []model.VehicleRequest
	if err := db.Preload(clause.Associations).
		Where("status = ?", model.VEHICLE_REQUEST_PENDING).
		Order("created_at ASC").
		Find(&requests).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return requests, nil
}

// UpdateVehicleRequest updates a vehicle request
func UpdateVehicleRequest(id uint, updates map[string]interface{}) error {
	db := database.GetDB()
	if err := db.Model(&model.VehicleRequest{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// ==================== CONDUCTOR REPOSITORY ====================

// AssignConductorToAssignment assigns a conductor to a vehicle assignment.
// Locks the conductor's own user row for the check + update, the same
// pattern used for shift assignments, so two concurrent assignments of the
// same conductor to different vehicle assignments can't both see "no active
// assignment" and both commit.
func AssignConductorToAssignment(assignmentID, conductorID uint) error {
	db := database.GetDB()
	return db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&userModel.Users{}, conductorID).Error; err != nil {
			return exception.HandleDBError(err)
		}
		var count int64
		if err := tx.Model(&model.VehicleAssignment{}).
			Where("conductor_id = ? AND id != ? AND status != ?", conductorID, assignmentID, model.VEHICLE_STATUS_RETURN_COMPLETED).
			Count(&count).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if count > 0 {
			return fmt.Errorf("conductor already has an active assignment")
		}
		if err := tx.Model(&model.VehicleAssignment{}).
			Where("id = ?", assignmentID).
			Update("conductor_id", conductorID).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	})
}

// UpdateConductorReport updates a vehicle assignment's status and headcount from a conductor report
func UpdateConductorReport(assignmentID uint, status model.VehicleAssignmentStatus, headcount *int, notes string) error {
	db := database.GetDB()
	updates := map[string]interface{}{
		"status": status,
	}
	if headcount != nil {
		updates["headcount"] = *headcount
	}
	if notes != "" {
		updates["notes"] = notes
	}
	if err := db.Model(&model.VehicleAssignment{}).Where("id = ?", assignmentID).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetVehicleAssignmentsByConductor retrieves assignments where the given user is the conductor
func GetVehicleAssignmentsByConductor(conductorID uint) ([]model.VehicleAssignment, error) {
	db := database.GetDB()
	var assignments []model.VehicleAssignment
	if err := db.Preload(clause.Associations).
		Where("conductor_id = ?", conductorID).
		Order("created_at DESC").
		Find(&assignments).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return assignments, nil
}

// IsConductorAssignedToRoute checks if a conductor has any vehicle assignment on a route
func IsConductorAssignedToRoute(conductorID, routeID uint) (bool, error) {
	db := database.GetDB()
	var count int64
	if err := db.Model(&model.VehicleAssignment{}).
		Where("conductor_id = ? AND route_id = ?", conductorID, routeID).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}
