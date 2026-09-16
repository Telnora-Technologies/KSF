package api

import (
	"net/http"
	"strconv"
	"time"

	performanceUsecase "github.com/ksf-service/pkg/performance/usecase"
	req "github.com/ksf-service/utils/http"
)

// GetMemberPerformance retrieves performance metrics for a specific unit member
// GET /api/v1/performance/members/{id}
func GetMemberPerformance(w http.ResponseWriter, r *http.Request) {
	memberID, err := req.GetRequestParams(r, "id")
	if err != nil || memberID == "" {
		req.SendSuccessResponse(w, false, nil, "Member ID is required", http.StatusBadRequest)
		return
	}

	memberIDUint, err := strconv.ParseUint(memberID, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid member ID", http.StatusBadRequest)
		return
	}

	// Parse optional date range from query parameters
	startDateStr := r.URL.Query().Get("start_date")
	endDateStr := r.URL.Query().Get("end_date")

	var startDate, endDate time.Time
	if startDateStr != "" {
		parsedStart, err := time.Parse("2006-01-02", startDateStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid start_date format (use YYYY-MM-DD)", http.StatusBadRequest)
			return
		}
		startDate = parsedStart
	}

	if endDateStr != "" {
		parsedEnd, err := time.Parse("2006-01-02", endDateStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid end_date format (use YYYY-MM-DD)", http.StatusBadRequest)
			return
		}
		endDate = parsedEnd
	}

	metrics, err := performanceUsecase.GetMemberPerformance(uint(memberIDUint), startDate, endDate, req.GetLoggedInUser(r))
	if err != nil {
		// GetMemberPerformance is the only one of the four performance
		// handlers whose authorization check lives inside the usecase
		// rather than an explicit AuthorizePerformanceAccess call here, so
		// its denial otherwise fell through to the generic 400 branch below
		// instead of the 403 every other performance endpoint returns for
		// the same kind of denial.
		status := http.StatusBadRequest
		if err.Error() == "unauthorized to view this member's performance data" {
			status = http.StatusForbidden
		}
		req.SendSuccessResponse(w, false, nil, err.Error(), status)
		return
	}

	req.SendSuccessResponse(w, true, metrics, "Member performance retrieved successfully", http.StatusOK)
}

// GetUnitPerformance retrieves performance report for all members of a unit
// GET /api/v1/performance/units/{id}
func GetUnitPerformance(w http.ResponseWriter, r *http.Request) {
	unitID, err := req.GetRequestParams(r, "id")
	if err != nil || unitID == "" {
		req.SendSuccessResponse(w, false, nil, "Unit ID is required", http.StatusBadRequest)
		return
	}

	unitIDUint, err := strconv.ParseUint(unitID, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid unit ID", http.StatusBadRequest)
		return
	}

	// Check authorization
	loggedInUser := req.GetLoggedInUser(r)
	if !performanceUsecase.AuthorizePerformanceAccess(loggedInUser, uint(unitIDUint)) {
		req.SendSuccessResponse(w, false, nil, "Unauthorized to view this unit's performance data", http.StatusForbidden)
		return
	}

	// Parse optional date range from query parameters
	startDateStr := r.URL.Query().Get("start_date")
	endDateStr := r.URL.Query().Get("end_date")

	var startDate, endDate time.Time
	if startDateStr != "" {
		parsedStart, err := time.Parse("2006-01-02", startDateStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid start_date format (use YYYY-MM-DD)", http.StatusBadRequest)
			return
		}
		startDate = parsedStart
	}

	if endDateStr != "" {
		parsedEnd, err := time.Parse("2006-01-02", endDateStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid end_date format (use YYYY-MM-DD)", http.StatusBadRequest)
			return
		}
		endDate = parsedEnd
	}

	report, err := performanceUsecase.GetUnitPerformance(uint(unitIDUint), startDate, endDate)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, report, "Unit performance report retrieved successfully", http.StatusOK)
}

// GetAllUnitsPerformance retrieves performance reports for all units
// GET /api/v1/performance/all-units
func GetAllUnitsPerformance(w http.ResponseWriter, r *http.Request) {
	// Check authorization
	loggedInUser := req.GetLoggedInUser(r)
	if !performanceUsecase.AuthorizePerformanceAccess(loggedInUser, 0) {
		req.SendSuccessResponse(w, false, nil, "Unauthorized to view performance data", http.StatusForbidden)
		return
	}

	// Parse optional date range from query parameters
	startDateStr := r.URL.Query().Get("start_date")
	endDateStr := r.URL.Query().Get("end_date")

	var startDate, endDate time.Time
	if startDateStr != "" {
		parsedStart, err := time.Parse("2006-01-02", startDateStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid start_date format (use YYYY-MM-DD)", http.StatusBadRequest)
			return
		}
		startDate = parsedStart
	}

	if endDateStr != "" {
		parsedEnd, err := time.Parse("2006-01-02", endDateStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid end_date format (use YYYY-MM-DD)", http.StatusBadRequest)
			return
		}
		endDate = parsedEnd
	}

	reports, err := performanceUsecase.GetAllUnitsPerformance(startDate, endDate)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, reports, "All units performance reports retrieved successfully", http.StatusOK)
}

// GetUserPerformanceByUnit retrieves performance metrics for a specific user within a unit
// GET /api/v1/performance/units/{unit_id}/members/{member_id}
func GetUserPerformanceByUnit(w http.ResponseWriter, r *http.Request) {
	unitID, err := req.GetRequestParams(r, "unit_id")
	if err != nil || unitID == "" {
		req.SendSuccessResponse(w, false, nil, "Unit ID is required", http.StatusBadRequest)
		return
	}

	memberID, err := req.GetRequestParams(r, "member_id")
	if err != nil || memberID == "" {
		req.SendSuccessResponse(w, false, nil, "Member ID is required", http.StatusBadRequest)
		return
	}

	unitIDUint, err := strconv.ParseUint(unitID, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid unit ID", http.StatusBadRequest)
		return
	}

	memberIDUint, err := strconv.ParseUint(memberID, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid member ID", http.StatusBadRequest)
		return
	}

	// Check authorization
	loggedInUser := req.GetLoggedInUser(r)
	if !performanceUsecase.AuthorizePerformanceAccess(loggedInUser, uint(unitIDUint)) {
		req.SendSuccessResponse(w, false, nil, "Unauthorized to view this unit's performance data", http.StatusForbidden)
		return
	}

	// Parse optional date range from query parameters
	startDateStr := r.URL.Query().Get("start_date")
	endDateStr := r.URL.Query().Get("end_date")

	var startDate, endDate time.Time
	if startDateStr != "" {
		parsedStart, err := time.Parse("2006-01-02", startDateStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid start_date format (use YYYY-MM-DD)", http.StatusBadRequest)
			return
		}
		startDate = parsedStart
	}

	if endDateStr != "" {
		parsedEnd, err := time.Parse("2006-01-02", endDateStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid end_date format (use YYYY-MM-DD)", http.StatusBadRequest)
			return
		}
		endDate = parsedEnd
	}

	metrics, err := performanceUsecase.GetUserPerformanceByUnit(uint(unitIDUint), uint(memberIDUint), startDate, endDate)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, metrics, "User performance retrieved successfully", http.StatusOK)
}
