package usecase

import (
	"fmt"
	"time"

	performanceModel "github.com/ksf-service/pkg/performance/model"
	performanceRepo "github.com/ksf-service/pkg/performance/repository"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
)

// GetMemberPerformance retrieves performance metrics for a specific team
// member. Unlike its three sibling handlers this package used to have, this
// one had no authorization check at all — any authenticated user could pull
// any other user's full performance metrics.
//
// C2c: the permanent Unit Head's equivalent, unit-scoped branch
// (IsUserMemberOfUnitsHeadedBy) was removed here as part of retiring the
// whole legacy units system — Team Lead's per-operation scoping already
// covers the same kind of case independently, so removing it changes
// nothing for anyone who only ever had it through Team Lead standing. The
// sibling unit-wide report functions (GetUnitPerformance,
// GetAllUnitsPerformance, GetUserPerformanceByUnit) were removed outright,
// not swapped - nothing on the phone has called them since the screen that
// showed unit performance was removed (see C2b, which tracks rebuilding a
// real roster/operation-based replacement from scratch, later).
func GetMemberPerformance(userID uint, startDate, endDate time.Time, viewer userModel.Users) (*performanceModel.PerformanceMetrics, error) {
	if userID == 0 {
		return nil, fmt.Errorf("user ID is required")
	}

	if viewer.ID != userID {
		authorized := false
		for _, userRole := range viewer.Roles {
			if userRole.Role != nil && (userRole.Role.Name == userModel.ROLE_ADMIN || userRole.Role.Name == userModel.ROLE_MONITORING) {
				authorized = true
				break
			}
		}
		if !authorized {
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
