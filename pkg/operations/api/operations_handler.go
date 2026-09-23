package api

import (
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/operations/usecase"
	req "github.com/ksf-service/utils/http"
)

// OperationsHandler handles HTTP requests
func CreateOperationZone(w http.ResponseWriter, r *http.Request) {
	request := model.OperationalZones{}
	req.GetRequestBody(r, &request)
	request.ID = 0 // a new zone, never an overwrite of an existing one
	admin := req.GetLoggedInUser(r)
	err := request.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	request.Creator = &admin
	zone, err := usecase.CreatOperationZone(request)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "Operation Zone created successfully", http.StatusCreated)
}

func RestrictUnrestrictZone(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "zone_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid zone ID", http.StatusBadRequest)
		return
	}

	type Rest struct {
		Restrict bool `gorm:"default:false" json:"restrict"`
	}
	reqq := Rest{}
	req.GetRequestBody(r, &reqq)
	zone, err := usecase.RestricUnrestrictZone(uint(intID), reqq.Restrict)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "Zone modified", http.StatusCreated)
}

func GetAllZones(w http.ResponseWriter, r *http.Request) {
	zones, err := usecase.GetAllZones()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zones, "Operation Zones retrieved successfully", http.StatusOK)
}

func UpdateOperationZone(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "zone_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid zone ID", http.StatusBadRequest)
		return
	}

	request := model.OperationalZones{}
	req.GetRequestBody(r, &request)
	err = request.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	zone, err := usecase.UpdateOperationZone(uint(intID), request)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, zone, "Zone updated successfully", http.StatusOK)
}

func DeleteOperationZone(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "zone_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid zone ID", http.StatusBadRequest)
		return
	}

	if err := usecase.DeleteOperationZone(uint(intID)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Zone deleted successfully", http.StatusOK)
}

func CreateOperations(w http.ResponseWriter, r *http.Request) {
	request := model.Operations{}
	req.GetRequestBody(r, &request)
	request.ID = 0 // a new operation, never an overwrite of an existing one
	admin := req.GetLoggedInUser(r)
	log.Printf("Creating operation with request: %+v", request)
	err := request.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	request.Creator = &admin
	operation, err := usecase.CreateOperations(request)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operation, "Operation created successfully", http.StatusCreated)
}

func AttachOperationToUser(w http.ResponseWriter, r *http.Request) {
	request := model.AttachOperationalZoneRequest{}
	req.GetRequestBody(r, &request)
	err := request.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	operation, err := usecase.AttachOperationToUser(request.UserId, request.OperationId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operation, "Operation attached to user successfully", http.StatusOK)
}

func GetAllOperations(w http.ResponseWriter, r *http.Request) {
	operations, err := usecase.GetAllOperations()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operations, "Operations retrieved successfully", http.StatusOK)
}

func UpdateOperation(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "operation_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid operation ID", http.StatusBadRequest)
		return
	}

	request := model.Operations{}
	req.GetRequestBody(r, &request)
	err = request.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if request.Status == "" {
		request.Status = "active"
	}

	operation, err := usecase.UpdateOperation(uint(intID), request)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operation, "Operation updated successfully", http.StatusOK)
}

func DeleteOperation(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "operation_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid operation ID", http.StatusBadRequest)
		return
	}

	if err := usecase.DeleteOperation(uint(intID)); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Operation deleted successfully", http.StatusOK)
}

func GetAllOperationsByGideonId(w http.ResponseWriter, r *http.Request) {
	gideonId := req.GetLoggedInUser(r).ID
	operations, err := usecase.GetAllOperationsByGideon(gideonId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operations, "Operations retrieved successfully", http.StatusOK)
}

func GetAllOperationsByGideonIdAndperationsId(w http.ResponseWriter, r *http.Request) {
	gideonId := req.GetLoggedInUser(r).ID
	item, err := req.GetRequestParams(r, "operation_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	// Convert item to uint, type is string
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid operation ID", http.StatusBadRequest)
		return
	}

	operations, err := usecase.GetAllOperationsByGideonById(gideonId, uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operations, "Operations retrieved successfully", http.StatusOK)
}

func ArchiveOperation(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "operation_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid operation ID", http.StatusBadRequest)
		return
	}

	operation, err := usecase.ArchiveOperation(uint(intID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operation, "Operation archived successfully", http.StatusOK)
}

func SearchOperations(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	name := query.Get("name")
	venue := query.Get("venue")
	status := query.Get("status")

	var zoneId *uint
	if zoneIdStr := query.Get("zone_id"); zoneIdStr != "" {
		id, err := strconv.ParseUint(zoneIdStr, 10, 32)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid zone_id", http.StatusBadRequest)
			return
		}
		z := uint(id)
		zoneId = &z
	}

	// Operations.event_date is stored as a bare "YYYY-MM-DD" date (no time
	// component), so from/to are parsed and compared at day precision to
	// match — a stricter timestamp format here would reject every date a
	// real Operation actually has.
	var from, to *time.Time
	if fromStr := query.Get("from"); fromStr != "" {
		t, err := time.Parse("2006-01-02", fromStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid from date; use format YYYY-MM-DD", http.StatusBadRequest)
			return
		}
		from = &t
	}
	if toStr := query.Get("to"); toStr != "" {
		t, err := time.Parse("2006-01-02", toStr)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid to date; use format YYYY-MM-DD", http.StatusBadRequest)
			return
		}
		to = &t
	}

	page, _ := strconv.Atoi(query.Get("page"))
	limit, _ := strconv.Atoi(query.Get("limit"))

	operations, total, err := usecase.SearchOperations(name, venue, status, from, to, zoneId, page, limit)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, map[string]interface{}{"operations": operations, "total": total}, "Operations retrieved successfully", http.StatusOK)
}

// GetOperationIncidents returns every report submitted during an operation,
// optionally filtered by unit/type and sorted chronologically.
func GetOperationIncidents(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "operation_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid operation ID", http.StatusBadRequest)
		return
	}

	query := r.URL.Query()
	unitFilter := query.Get("unit")
	typeFilter := query.Get("type")
	sortBy := query.Get("sort") // "asc" or "desc" (default)

	incidents, err := usecase.GetOperationIncidents(uint(intID), unitFilter, typeFilter, sortBy, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "Operation reports retrieved successfully", http.StatusOK)
}

func AddOprationEventSummary(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "operation_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	// Convert item to uint, type is string
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid operation ID", http.StatusBadRequest)
		return
	}

	type Summary struct {
		EventSummary map[string]interface{} `json:"event_summary"`
	}
	summary := Summary{}
	req.GetRequestBody(r, &summary)
	eventSummary := summary.EventSummary
	if len(eventSummary) == 0 {
		req.SendSuccessResponse(w, false, nil, "Event summary cannot be empty", http.StatusBadRequest)
		return
	}

	operation, err := usecase.AddOperationSummary(uint(intID), eventSummary, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operation, "Operation event summary added successfully", http.StatusOK)
}

// SendOperationReport compiles the operation's incidents plus Gideon's narrative
// into a report, saves it, and broadcasts it to Admin/Gideon.
func SendOperationReport(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "operation_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid operation ID", http.StatusBadRequest)
		return
	}

	type body struct {
		Narrative string `json:"narrative"`
	}
	b := body{}
	req.GetRequestBody(r, &b)
	if b.Narrative == "" {
		req.SendSuccessResponse(w, false, nil, "narrative is required", http.StatusBadRequest)
		return
	}

	operation, err := usecase.SendOperationReport(uint(intID), b.Narrative, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operation, "Operation report sent successfully", http.StatusOK)
}
