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

// GetOrgComplianceSummary (C2b): a real, roster/operation-based org-wide
// compliance snapshot for M&E's Compliance screen, replacing the old
// units-based report this screen used to read from (nothing was left to
// read once units were retired - see G6). Admin/M&E only, same org-wide
// oversight scope already used for reports/analytics elsewhere.
func GetOrgComplianceSummary(actor userModel.Users) (*performanceModel.OrgComplianceSummary, error) {
	authorized := false
	for _, userRole := range actor.Roles {
		if userRole.Role != nil && (userRole.Role.Name == userModel.ROLE_ADMIN || userRole.Role.Name == userModel.ROLE_MONITORING) {
			authorized = true
			break
		}
	}
	if !authorized {
		return nil, fmt.Errorf("unauthorized to view org-wide compliance data")
	}

	rosterCount, presentCount, incidentCount, resolvedIncidentCount, operationCount, err := performanceRepo.GetOrgComplianceStats()
	if err != nil {
		return nil, err
	}

	summary := &performanceModel.OrgComplianceSummary{
		HasData:               operationCount > 0,
		OperationCount:        operationCount,
		RosterCount:           rosterCount,
		PresentCount:          presentCount,
		IncidentCount:         incidentCount,
		ResolvedIncidentCount: resolvedIncidentCount,
	}
	if rosterCount > presentCount {
		summary.MissedCount = rosterCount - presentCount
	}
	if rosterCount > 0 {
		summary.AttendanceRate = float64(presentCount) / float64(rosterCount) * 100
	}

	// Compliance score blends attendance with how well incidents on these
	// operations are being resolved - same "drop what has no data instead of
	// zeroing it" spirit as calculatePerformanceScore above, so a genuinely
	// incident-free stretch never drags the score down for lack of incidents.
	var scoreSum, weightSum float64
	if rosterCount > 0 {
		scoreSum += summary.AttendanceRate * 0.6
		weightSum += 0.6
	}
	if incidentCount > 0 {
		resolutionRate := float64(resolvedIncidentCount) / float64(incidentCount) * 100
		scoreSum += resolutionRate * 0.4
		weightSum += 0.4
	}
	if weightSum > 0 {
		summary.ComplianceScore = scoreSum / weightSum
	}

	return summary, nil
}
