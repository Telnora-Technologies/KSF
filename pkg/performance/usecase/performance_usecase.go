package usecase

import (
	"fmt"
	"log"
	"time"

	performanceModel "github.com/ksf-service/pkg/performance/model"
	performanceRepo "github.com/ksf-service/pkg/performance/repository"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	unitsUsecase "github.com/ksf-service/pkg/units/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
)

// GetMemberPerformance retrieves performance metrics for a specific unit
// member. Unlike its three sibling handlers in this package, this one had no
// authorization check at all — any authenticated user could pull any other
// user's full performance metrics.
func GetMemberPerformance(userID uint, startDate, endDate time.Time, viewer userModel.Users) (*performanceModel.PerformanceMetrics, error) {
	if userID == 0 {
		return nil, fmt.Errorf("user ID is required")
	}

	if viewer.ID != userID {
		authorized := false
		for _, userRole := range viewer.Roles {
			if userRole.Role != nil && (userRole.Role.Name == userModel.ROLE_GIDEON || userRole.Role.Name == userModel.ROLE_ADMIN || userRole.Role.Name == userModel.ROLE_MONITORING) {
				authorized = true
				break
			}
		}
		if !authorized {
			isHead, err := unitsUsecase.IsUserMemberOfUnitsHeadedBy(viewer.ID, userID)
			if err != nil {
				return nil, err
			}
			authorized = isHead
		}
		if !authorized {
			// Team Lead parity: same as a permanent Unit Head, but scoped to
			// whichever operation+role group the viewer currently leads.
			isLead, err := specialRolesUsecase.IsUserMemberOfGroupsLedBy(viewer.ID, userID)
			if err != nil {
				return nil, err
			}
			authorized = isLead
		}
		if !authorized {
			return nil, fmt.Errorf("unauthorized to view this member's performance data")
		}
	}

	// Default to last 30 days if not specified
	if startDate.IsZero() || endDate.IsZero() {
		endDate = time.Now()
		startDate = endDate.AddDate(0, 0, -30)
	}

	// Validate date range
	if startDate.After(endDate) {
		return nil, fmt.Errorf("start_date must be before end_date")
	}

	return performanceRepo.GetUnitMemberPerformance(userID, startDate, endDate)
}

// GetUnitPerformance retrieves performance report for all members of a unit
func GetUnitPerformance(unitID uint, startDate, endDate time.Time) (*performanceModel.UnitPerformanceReport, error) {
	if unitID == 0 {
		return nil, fmt.Errorf("unit ID is required")
	}

	// Default to last 30 days if not specified
	if startDate.IsZero() || endDate.IsZero() {
		endDate = time.Now()
		startDate = endDate.AddDate(0, 0, -30)
	}

	// Validate date range
	if startDate.After(endDate) {
		return nil, fmt.Errorf("start_date must be before end_date")
	}

	return performanceRepo.GetUnitPerformanceReport(unitID, startDate, endDate)
}

// GetAllUnitsPerformance retrieves performance reports for all units
func GetAllUnitsPerformance(startDate, endDate time.Time) ([]performanceModel.UnitPerformanceReport, error) {
	// Default to last 30 days if not specified
	if startDate.IsZero() || endDate.IsZero() {
		endDate = time.Now()
		startDate = endDate.AddDate(0, 0, -30)
	}

	// Validate date range
	if startDate.After(endDate) {
		return nil, fmt.Errorf("start_date must be before end_date")
	}

	return performanceRepo.GetAllUnitsPerformance(startDate, endDate)
}

// GetUserPerformanceByUnit retrieves performance metrics for a specific user within a unit
func GetUserPerformanceByUnit(unitID, userID uint, startDate, endDate time.Time) (*performanceModel.PerformanceMetrics, error) {
	if unitID == 0 || userID == 0 {
		return nil, fmt.Errorf("unit ID and user ID are required")
	}

	// Default to last 30 days if not specified
	if startDate.IsZero() || endDate.IsZero() {
		endDate = time.Now()
		startDate = endDate.AddDate(0, 0, -30)
	}

	// Validate date range
	if startDate.After(endDate) {
		return nil, fmt.Errorf("start_date must be before end_date")
	}

	// The handler authorizes the caller against unitID, but this function
	// never checked that userID actually belongs to unitID — a caller
	// authorized for their own unit could pull any other unit's member's
	// performance data just by passing a different userID.
	isMember, err := unitsUsecase.IsUserMemberOfUnit(userID, unitID)
	if err != nil {
		return nil, err
	}
	if !isMember {
		return nil, fmt.Errorf("user is not a member of this unit")
	}

	return performanceRepo.GetUnitMemberPerformance(userID, startDate, endDate)
}

// AuthorizePerformanceAccess checks if the user has permission to view performance data
func AuthorizePerformanceAccess(viewer userModel.Users, targetUnitID uint) bool {
	// Gideon, Admin, and Monitoring can view performance data org-wide.
	// Access Control is deliberately excluded here — the frontend permission
	// model (performanceMetrics/performanceOwnUnit/performanceGlobal) has
	// always marked Access Control as having zero performance visibility,
	// but this function previously granted it anyway, letting any Access
	// Control account pull every unit's/member's performance data directly
	// via the API regardless of what the UI showed them.
	for _, userRole := range viewer.Roles {
		if userRole.Role != nil && (userRole.Role.Name == userModel.ROLE_GIDEON || userRole.Role.Name == userModel.ROLE_ADMIN || userRole.Role.Name == userModel.ROLE_MONITORING) {
			return true
		}
	}

	// Unit heads can view their own unit's performance only — previously
	// this granted access to any unit's data regardless of who actually
	// headed it.
	for _, userRole := range viewer.Roles {
		if userRole.Role != nil && userRole.Role.Name == userModel.ROLE_UNIT_HEAD {
			isHead, err := unitsUsecase.IsUnitHeadOf(viewer.ID, targetUnitID)
			if err != nil {
				log.Println("error checking unit headship for performance access:", err)
				return false
			}
			return isHead
		}
	}

	return false
}
