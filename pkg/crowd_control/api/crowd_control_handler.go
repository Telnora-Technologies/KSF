package api

import (
	"encoding/json"
	"net/http"
	"strconv"

	incidentModel "github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/crowd_control/model"
	"github.com/ksf-service/pkg/crowd_control/usecase"
	req "github.com/ksf-service/utils/http"
)

type healthResponse struct {
	Service string `json:"service"`
	Status  string `json:"status"`
}

// Health is a simple placeholder handler
func Health(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(healthResponse{Service: "crowd_control", Status: "ok"})
}

func parseIncidentID(r *http.Request) (uint, error) {
	item, err := req.GetRequestParams(r, "incident_id")
	if err != nil {
		return 0, err
	}
	id, err := strconv.Atoi(item)
	if err != nil {
		return 0, err
	}
	return uint(id), nil
}

// EscalateSeverity handles POST /crowd_control/incident/{incident_id}/escalate-severity
func EscalateSeverity(w http.ResponseWriter, r *http.Request) {
	var body model.EscalateSeverityRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid request body", http.StatusBadRequest)
		return
	}
	incidentID, err := parseIncidentID(r)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.EscalateSeverity(incidentID, body.Severity, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Severity escalated", http.StatusOK)
}

// AddNote handles POST /crowd_control/incident/{incident_id}/note
func AddNote(w http.ResponseWriter, r *http.Request) {
	var body model.AddNoteRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid request body", http.StatusBadRequest)
		return
	}
	incidentID, err := parseIncidentID(r)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.AddNote(incidentID, body.Note, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Note added", http.StatusOK)
}

// UploadMedia handles POST /crowd_control/media
func UploadMedia(w http.ResponseWriter, r *http.Request) {
	var body model.UploadMediaRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid request body", http.StatusBadRequest)
		return
	}
	url, err := usecase.UploadMedia(body.Media)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, model.UploadMediaResponse{URL: url}, "Media uploaded", http.StatusOK)
}

// ReportAndNotify handles POST /crowd_control/report
func ReportAndNotify(w http.ResponseWriter, r *http.Request) {
	var body model.ReportAndNotifyRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid request body", http.StatusBadRequest)
		return
	}

	mediaURLs := ""
	for i, url := range body.MediaURLs {
		if i > 0 {
			mediaURLs += ","
		}
		mediaURLs += url
	}

	notes := ""
	if body.ReportingOfficer != "" {
		notes = "Reporting Officer: " + body.ReportingOfficer
		if body.OfficerContact != "" {
			notes += " | Contact: " + body.OfficerContact
		}
	}

	incident := incidentModel.Incident{
		Title:       body.Type,
		ReportType:  incidentModel.ReportTypeCrowdControl,
		Type:        body.Type,
		Description: body.Description,
		Severity:    body.Severity,
		MediaURLs:   mediaURLs,
		Notes:       notes,
		OperationId: body.OperationId,
		IncidentLocation: &incidentModel.IncidentLocation{
			Address: body.Location,
			Region:  body.Region,
		},
	}

	inc, alertNotSent, err := usecase.CreateReportAndNotify(incident, body.NotifyQRF, body.NotifyGideon, body.NotifyAdmin, body.Emergency, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	if alertNotSent != "" {
		// The report is saved (201) but nobody was told: say so in a field the
		// phone reads, so it never shows "Notified" for an alert that failed.
		req.SendSuccessResponseWithMetadata(w, true, inc, "Report filed, but the alert was not sent: "+alertNotSent, http.StatusCreated, map[string]string{"alert_not_sent": alertNotSent})
		return
	}
	req.SendSuccessResponse(w, true, inc, "Report filed", http.StatusCreated)
}
