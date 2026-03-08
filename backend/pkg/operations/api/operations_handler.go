package api

import (
	"log"
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/operations/usecase"
	req "github.com/ksf-service/utils/http"
)

// OperationsHandler handles HTTP requests
func CreateOperationZone(w http.ResponseWriter, r *http.Request) {
	request := model.OperationalZones{}
	req.GetRequestBody(r, &request)
	admin := req.GetLoggedInUser()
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

func CreateOperations(w http.ResponseWriter, r *http.Request) {
	request := model.Operations{}
	req.GetRequestBody(r, &request)
	admin := req.GetLoggedInUser()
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

func GetAllOperationsByGideonId(w http.ResponseWriter, r *http.Request) {
	gideonId := req.GetLoggedInUser().ID
	operations, err := usecase.GetAllOperationsByGideon(gideonId)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operations, "Operations retrieved successfully", http.StatusOK)
}

func GetAllOperationsByGideonIdAndperationsId(w http.ResponseWriter, r *http.Request) {
	gideonId := req.GetLoggedInUser().ID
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

	operations, err := usecase.GetAllOperationsByGideonById(gideonId, uint(intID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operations, "Operations retrieved successfully", http.StatusOK)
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

	operation, err := usecase.AddOperationSummary(uint(intID), eventSummary, req.GetLoggedInUser())
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, operation, "Operation event summary added successfully", http.StatusOK)
}
