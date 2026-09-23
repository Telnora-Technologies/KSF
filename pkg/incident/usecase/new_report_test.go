package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/incident/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

// A reporter must not be able to overwrite an existing report, or file one that
// is already Closed / escalated / credited to someone else, by sending extra
// fields. Only what a reporter may choose survives.
func TestNewReportFromRequest_DropsEverythingTheServerOwns(t *testing.T) {
	now := time.Now()
	opID := uint(4)
	suspect := uint(8)
	escalatedRole := "surveillance"
	hostile := model.Incident{
		// what a reporter legitimately sends
		Title:       "Fight at gate",
		ReportType:  model.ReportTypeCrowdControl,
		Type:        "fight",
		Description: "Two men fighting",
		Severity:    "critical",
		MediaURLs:   "data:image/png;base64,AAAA",
		Notes:       "Reporting Officer: A",
		OperationId: &opID,
		SuspectName: "X", VehiclePlate: "ABC-123", SuspectID: &suspect, SuspectType: "person",
		IncidentLocation: &model.IncidentLocation{ID: 12, Address: "Gate 3", Region: "North", Latitude: 1.5, Longitude: 2.5},

		// what the server owns: none of this may survive
		ID:              57,
		IncidentCode:    "INC-FORGED",
		Status:          "Closed",
		QRFStatus:       "Completed",
		CreatorId:       99,
		Creator:         &userModel.Users{ID: 99},
		AssignedTo:      5,
		AssignedBy:      6,
		EscalatedToQRF:  true,
		EscalatedRole:   &escalatedRole,
		TimeResolved:    &now,
		TimeAccepted:    &now,
		TimeEnRoute:     &now,
		TimeOnScene:     &now,
		ResolutionType:  "resolved",
		ActionTaken:     "none",
		NameOfResponder: "Forged",
		Outcome:         "fine",
		Remarks:         "forged",
		ReviewedById:    &suspect,
		ReviewedBy:      &userModel.Users{ID: 7},
		Operation:       &operationsModel.Operations{ID: 4},
		Unit:            "Alpha",
	}

	got := NewReportFromRequest(hostile)

	// the server-owned fields are all back to their zero values
	if got.ID != 0 {
		t.Errorf("ID must be 0 (new row), got %d", got.ID)
	}
	if got.IncidentCode != "" || got.Status != "" || got.QRFStatus != "" {
		t.Errorf("code/status/queue status must be blank so the server sets them: %q %q %q", got.IncidentCode, got.Status, got.QRFStatus)
	}
	if got.CreatorId != 0 || got.Creator != nil {
		t.Errorf("creator must be dropped")
	}
	if got.AssignedTo != 0 || got.AssignedBy != 0 || got.EscalatedToQRF || got.EscalatedRole != nil {
		t.Errorf("assignment / escalation must be dropped")
	}
	if got.TimeResolved != nil || got.TimeAccepted != nil || got.TimeEnRoute != nil || got.TimeOnScene != nil {
		t.Errorf("response times must be dropped")
	}
	if got.ResolutionType != "" || got.ActionTaken != "" || got.NameOfResponder != "" || got.Outcome != "" || got.Remarks != "" {
		t.Errorf("response / review text must be dropped")
	}
	if got.ReviewedById != nil || got.ReviewedBy != nil || got.Operation != nil || got.Unit != "" {
		t.Errorf("reviewer / nested operation / client-chosen unit must be dropped")
	}
	if got.IncidentLocation == nil || got.IncidentLocation.ID != 0 {
		t.Fatalf("the location must be kept but with a fresh id: %+v", got.IncidentLocation)
	}

	// what the reporter is allowed to choose is kept
	if got.Title != "Fight at gate" || got.ReportType != model.ReportTypeCrowdControl || got.Type != "fight" ||
		got.Description != "Two men fighting" || got.Severity != "critical" || got.Notes != "Reporting Officer: A" ||
		got.MediaURLs != "data:image/png;base64,AAAA" {
		t.Errorf("allowed fields were lost: %+v", got)
	}
	if got.OperationId == nil || *got.OperationId != 4 {
		t.Errorf("operation_id must be kept (it is verified later against the roster)")
	}
	if got.SuspectName != "X" || got.VehiclePlate != "ABC-123" || got.SuspectID == nil || got.SuspectType != "person" {
		t.Errorf("suspect / vehicle fields were lost")
	}
	if got.IncidentLocation.Address != "Gate 3" || got.IncidentLocation.Region != "North" ||
		got.IncidentLocation.Latitude != 1.5 || got.IncidentLocation.Longitude != 2.5 {
		t.Errorf("location details were lost: %+v", got.IncidentLocation)
	}
}

func TestNewReportFromRequest_NoLocationStaysNil(t *testing.T) {
	if got := NewReportFromRequest(model.Incident{Title: "x"}); got.IncidentLocation != nil {
		t.Fatalf("expected nil location, got %+v", got.IncidentLocation)
	}
}
