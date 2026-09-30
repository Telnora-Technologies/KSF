package usecase

import (
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	incidentUsecase "github.com/ksf-service/pkg/incident/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
)

var severityRank = map[string]int{
	"minor":    1,
	"moderate": 2,
	"critical": 3,
}

// authorizeCrowdControlIncidentAction allows Admin, a Gideon for incidents on
// an operation they command, the incident's assigned responder, or the
// incident's own creator — a Crowd Control officer manages the reports they
// file themselves in the field, without needing a separate assignment step
// first (unlike QRF's assigned-only model, since crowd_control incidents
// aren't dispatched the same way). A Gideon is operation-only, so their
// override no longer reaches other operations' incidents.
func authorizeCrowdControlIncidentAction(incident incidentModel.Incident, actor userModel.Users) error {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	if userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) {
		inScope, err := incidentUsecase.IsIncidentInGideonScope(incident, actor)
		if err != nil {
			return err
		}
		if inScope {
			return nil
		}
	}
	if incident.ReportType != incidentModel.ReportTypeCrowdControl {
		return fmt.Errorf("this action is only available on a crowd control report")
	}
	if incident.AssignedTo != 0 && incident.AssignedTo == actor.ID {
		return nil
	}
	if incident.CreatorId == actor.ID {
		return nil
	}
	return fmt.Errorf("you can only act on a crowd control report you filed or are assigned to")
}

// EscalateSeverity raises an incident's severity (minor -> moderate ->
// critical), replacing the old behavior where "Escalate" only wrote a
// descriptive note without touching the severity field.
func EscalateSeverity(incidentID uint, newSeverity string, actor userModel.Users) (incidentModel.Incident, error) {
	rank, ok := severityRank[newSeverity]
	if !ok {
		return incidentModel.Incident{}, fmt.Errorf("severity must be one of: minor, moderate, critical")
	}

	db := database.GetDB()
	var incident incidentModel.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return incidentModel.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return incidentModel.Incident{}, fmt.Errorf("incident not found")
	}

	if authErr := authorizeCrowdControlIncidentAction(incident, actor); authErr != nil {
		return incidentModel.Incident{}, authErr
	}

	// An unrecognized current severity (blank, or a legacy/foreign value) must
	// not silently skip the upward-only check — treat it as the lowest rank
	// so any recognized target severity still counts as "upward."
	currentRank := severityRank[incident.Severity]
	if rank <= currentRank {
		return incidentModel.Incident{}, fmt.Errorf("severity must escalate upward from the current level (%s)", incident.Severity)
	}

	oldSeverity := incident.Severity
	incident.Severity = newSeverity
	note := fmt.Sprintf("[SEVERITY ESCALATED] %s -> %s by %s %s", oldSeverity, newSeverity, actor.Firstname, actor.Lastname)
	if incident.Notes != "" {
		incident.Notes = incident.Notes + "\n" + time.Now().Format("2006-01-02 15:04:05") + ": " + note
	} else {
		incident.Notes = time.Now().Format("2006-01-02 15:04:05") + ": " + note
	}

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return incidentModel.Incident{}, exception.HandleDBError(saveErr.Error)
	}

	// This used to just save the new severity and stop - unlike
	// CreateReportAndNotify (the original filing), bumping an already-filed
	// report's severity told nobody, even when raising it all the way to
	// critical. Same broadcast convention as the original filing: QRF,
	// Gideon and Admin.
	roleTarget := func(role userModel.Role) broadcastModel.BroadcastTarget {
		roleName := string(role)
		return broadcastModel.BroadcastTarget{RoleName: &roleName}
	}
	escalationBroadcast := broadcastModel.Broadcast{
		Title:   fmt.Sprintf("Crowd Control: severity raised to %s", newSeverity),
		Type:    "text",
		Message: fmt.Sprintf("%s %s raised incident %s from %s to %s severity.", actor.Firstname, actor.Lastname, incident.IncidentCode, oldSeverity, newSeverity),
		Targets: []broadcastModel.BroadcastTarget{
			roleTarget(userModel.ROLE_QUICK_RESPONSE),
			roleTarget(userModel.ROLE_GIDEON),
			roleTarget(userModel.ROLE_ADMIN),
		},
	}
	if _, bErr := broadcastUsecase.BroadCastMessage(escalationBroadcast, actor); bErr != nil {
		log.Printf("Incident %s: severity-escalation broadcast failed: %v", incident.IncidentCode, bErr)
	}

	return incident, nil
}

// AddNote appends a timestamped note to a crowd_control incident. This
// exists separately from incident.AddIncidentNote because that function is
// gated by authorizeQRFAssignee (QRF-assigned-responder only) — crowd
// control officers managing their own filed reports need a different scope,
// see authorizeCrowdControlIncidentAction.
func AddNote(incidentID uint, note string, actor userModel.Users) (incidentModel.Incident, error) {
	if strings.TrimSpace(note) == "" {
		return incidentModel.Incident{}, fmt.Errorf("note is required")
	}

	db := database.GetDB()
	var incident incidentModel.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return incidentModel.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return incidentModel.Incident{}, fmt.Errorf("incident not found")
	}

	if authErr := authorizeCrowdControlIncidentAction(incident, actor); authErr != nil {
		return incidentModel.Incident{}, authErr
	}

	if incident.Notes != "" {
		incident.Notes = incident.Notes + "\n" + time.Now().Format("2006-01-02 15:04:05") + ": " + note
	} else {
		incident.Notes = time.Now().Format("2006-01-02 15:04:05") + ": " + note
	}

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return incidentModel.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	userrepo.UpdateAuditLog(actor, "incident_note", fmt.Sprintf("added a note to incident %s", incident.IncidentCode))
	return incident, nil
}

// UploadMedia decodes a base64 data URI and uploads it to S3, returning the
// public URL. Synchronous (unlike the fire-and-forget goroutine pattern used
// when media rides along inside a create call) because callers need the URL
// back before they can include it in a subsequent incident/report payload.
func UploadMedia(mediaDataURI string) (string, error) {
	data, contentType, err := misc.ParseBase64Image(mediaDataURI)
	if err != nil {
		return "", fmt.Errorf("invalid media data: %w", err)
	}
	link, err := misc.UploadItemToS3(data, contentType, map[string]string{
		"path_prefix": "crowd_control_media/",
	})
	if err != nil {
		return "", fmt.Errorf("failed to upload media: %w", err)
	}
	return link, nil
}

// CreateReportAndNotify files a crowd_control incident and, in the same
// request, fires a targeted broadcast to the selected recipients —
// replacing the frontend's previous two-step, non-atomic
// create-incident-then-create-broadcast sequence where a failed second call
// silently left the first one's incident behind with no notification sent.
//
// The alert is sent before answering, and when it fails the caller is told
// (alertNotSent is the reason, "" when every alert went out): the report is
// saved either way, but the phone must never say "Notified" when nobody was.
func CreateReportAndNotify(req incidentModel.Incident, notifyQRF, notifyGideon, notifyAdmin, emergency bool, actor userModel.Users) (incident incidentModel.Incident, alertNotSent string, err error) {
	if emergency {
		req.Severity = "critical"
	}

	incident, err = incidentUsecase.ReportIncident(req, actor)
	if err != nil {
		return incidentModel.Incident{}, "", err
	}

	var targets []broadcastModel.BroadcastTarget
	addRoleTarget := func(role userModel.Role) {
		roleName := string(role)
		targets = append(targets, broadcastModel.BroadcastTarget{RoleName: &roleName})
	}
	if notifyQRF {
		addRoleTarget(userModel.ROLE_QUICK_RESPONSE)
	}
	if notifyGideon {
		addRoleTarget(userModel.ROLE_GIDEON)
	}
	if notifyAdmin {
		addRoleTarget(userModel.ROLE_ADMIN)
	}

	if len(targets) > 0 {
		broadcastType := "text"
		if emergency {
			broadcastType = "emergency"
		}
		message := fmt.Sprintf("A crowd control report (%s, %s severity) was filed at %s: %s", incident.Type, incident.Severity, req.IncidentLocation.Address, incident.Description)
		broadcast := broadcastModel.Broadcast{
			Title:   fmt.Sprintf("Crowd Control: %s", incident.Type),
			Type:    broadcastType,
			Message: message,
			Targets: targets,
		}
		if _, bErr := broadcastUsecase.BroadCastMessage(broadcast, actor); bErr != nil {
			log.Printf("Incident %s: crowd control report-and-notify broadcast failed: %v", incident.IncidentCode, bErr)
			alertNotSent = bErr.Error()
		}
	}

	return incident, alertNotSent, nil
}
