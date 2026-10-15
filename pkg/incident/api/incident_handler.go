package api

// IncidentHandler handles HTTP requests
import (
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/incident/usecase"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	req "github.com/ksf-service/utils/http"
)

type CloseIncidentRequest struct {
	ResolutionType string `json:"resolution_type"`
	Notes          string `json:"notes"`
	ActionTaken    string `json:"action_taken"`
	Outcome        string `json:"outcome"`
}

type AddNoteRequest struct {
	Note string `json:"note"`
}

type AttachMediaRequest struct {
	MediaBase64 string `json:"media_base64"`
	MediaType   string `json:"media_type"`
}

type ReassignIncidentRequest struct {
	// Role is one of qrf, access_control, crowd_control, surveillance,
	// traffic — the function taking over the incident, not a permanent
	// organizational Unit.
	Role string `json:"role"`
}

// UploadMediaRequest is the body for POST /incident/media. Media is carried
// as a base64 data URI ("data:<mime>;base64,...."), matching the same
// convention crowd_control's own equivalent upload endpoint already uses.
type UploadMediaRequest struct {
	Media string `json:"media"`
}

// UploadIncidentMedia handles POST /incident/media — uploads one captured
// file up front and returns its real URL, for a report screen to include in
// media_urls when it files the report right after.
func UploadIncidentMedia(w http.ResponseWriter, r *http.Request) {
	var body UploadMediaRequest
	if err := req.GetRequestBody(r, &body); err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid request body", http.StatusBadRequest)
		return
	}
	url, err := usecase.UploadIncidentMedia(body.Media)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, map[string]string{"url": url}, "Media uploaded", http.StatusOK)
}

func CreateIncident(w http.ResponseWriter, r *http.Request) {
	incident := model.Incident{}
	req.GetRequestBody(r, &incident)
	// Keep only what a reporter may choose; the id, status, creator and the
	// response/review fields are the server's to set (see NewReportFromRequest).
	incident = usecase.NewReportFromRequest(incident)
	user := req.GetLoggedInUser(r)
	err := incident.Validate()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	//item, _ := req.GetRequestParams(r, "assigned_to")
	item := req.GetRequestQueryItem(r, "assigned_to")
	log.Println("item", item)
	if item != "" {
		intID, err := strconv.Atoi(item)
		if err != nil {
			log.Println("============= invalid assigned_to id was passed ===========")
			req.SendSuccessResponse(w, false, nil, "invalid assigned_to id", http.StatusBadRequest)
			return
		}
		incident.AssignedTo = uint(intID)
	} else {
		incident.AssignedTo = 0
	}
	inc, err := usecase.ReportIncident(incident, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Incident reported", 201)
}

// GetMyActiveOperations lists the active operations the caller can file a
// report against, so the app can ask which one when there is more than one.
func GetMyActiveOperations(w http.ResponseWriter, r *http.Request) {
	ops, err := usecase.GetMyActiveOperations(req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, ops, "Operations retrieved", http.StatusOK)
}

func GetUserIncidents(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	incidents, err := usecase.GetIncidents(user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "Incidents retrieved", 200)
}

// GetIncidentsByUserID fetches incidents created by a specific user id (route param)
func GetIncidentsByUserID(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	item, _ := req.GetRequestParams(r, "user_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		log.Println("============= invalid user id was passed ===========")
		req.SendSuccessResponse(w, false, nil, "invalid user id", http.StatusBadRequest)
		return
	}
	incidents, err := usecase.GetIncidentsByUserID(uint(intID), user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "Incidents retrieved", 200)
}

func UpdateIncidentStatus(w http.ResponseWriter, r *http.Request) {
	incident := model.Incident{}
	req.GetRequestBody(r, &incident)
	//get incident id from query param
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		log.Println("============= invalid incident id was passed ===========")
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	err = usecase.UpdateIncidentStatus(uint(intID), incident.Status, req.GetLoggedInUser(r))
	if err != nil {
		// "Not allowed" is a 403 (the phone shows its message); a bad status or
		// unknown report stays a 400.
		status := http.StatusBadRequest
		if errors.Is(err, userUsecase.ErrForbidden) {
			status = http.StatusForbidden
		}
		req.SendSuccessResponse(w, false, nil, err.Error(), status)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Incident status updated", 200)
}

func UpdateIncidentDetails(w http.ResponseWriter, r *http.Request) {
	incident := model.Incident{}
	req.GetRequestBody(r, &incident)
	user := req.GetLoggedInUser(r)
	//get incident id from query param
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		log.Println("============= invalid incident id was passed ===========")
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.UpdateIncidentDetails(uint(intID), incident.ActionTaken, user, incident.Outcome)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Incident details updated", 200)
}

func GetQRFAssignedIncidents(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	incidents, err := usecase.GetQRFAssignedIncidents(user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "QRF assigned incidents retrieved", 200)
}

func GetClosedTodayIncidents(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	incidents, err := usecase.GetClosedTodayIncidents(user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	// G-closed-today: Incident used to be embedded anonymously here, which
	// Go's JSON encoder flattens onto the response object with no "incident"
	// key at all - every frontend consumer of this endpoint (the closed-today
	// list, its incident-detail link, and the analytics preview) expects the
	// nested {incident, response_duration} shape below and crashed reading
	// undefined.incident on every real row.
	type ResponseItem struct {
		Incident         model.Incident `json:"incident"`
		ResponseDuration string         `json:"response_duration"`
	}
	var responseItems []ResponseItem
	for _, inc := range incidents {
		duration := usecase.CalculateResponseDuration(inc)
		responseItems = append(responseItems, ResponseItem{
			Incident:         inc,
			ResponseDuration: duration.String(),
		})
	}
	req.SendSuccessResponse(w, true, responseItems, "Closed today incidents retrieved", 200)
}

func AcceptIncident(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.AcceptIncident(uint(intID), user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Incident accepted", 200)
}

func ReleaseIncident(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.ReleaseIncident(uint(intID), user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Incident released back to the queue", 200)
}

func MarkEnRoute(w http.ResponseWriter, r *http.Request) {
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.MarkEnRoute(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Marked as en route", 200)
}

func MarkOnScene(w http.ResponseWriter, r *http.Request) {
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.MarkOnScene(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Marked as on scene", 200)
}

func CloseIncident(w http.ResponseWriter, r *http.Request) {
	var reqBody CloseIncidentRequest
	if err := req.GetRequestBody(r, &reqBody); err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid request body", http.StatusBadRequest)
		return
	}
	user := req.GetLoggedInUser(r)
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.CloseIncident(uint(intID), reqBody.ResolutionType, reqBody.Notes, reqBody.ActionTaken, reqBody.Outcome, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Incident closed", 200)
}

func AddIncidentNote(w http.ResponseWriter, r *http.Request) {
	var reqBody AddNoteRequest
	if err := req.GetRequestBody(r, &reqBody); err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid request body", http.StatusBadRequest)
		return
	}
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.AddIncidentNote(uint(intID), reqBody.Note, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Note added", 200)
}

func AttachIncidentMedia(w http.ResponseWriter, r *http.Request) {
	var reqBody AttachMediaRequest
	if err := req.GetRequestBody(r, &reqBody); err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid request body", http.StatusBadRequest)
		return
	}
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.AttachMediaToIncident(uint(intID), reqBody.MediaBase64, reqBody.MediaType, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Media attached", 200)
}

// GetEscalations retrieves all escalated incidents (severity=critical)
func GetEscalations(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	incidents, err := usecase.GetEscalatedIncidents(user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "Escalated incidents retrieved", 200)
}

// GetIncidentsByTeamLead fetches incidents filed by anyone the caller
// currently leads. No id in the URL: always "whoever I
// currently lead", same as GetMyLeadershipDashboardQuery.
func GetIncidentsByTeamLead(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	incidents, err := usecase.GetIncidentsByTeamLead(user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "Team incidents retrieved", 200)
}

// EscalateIncidentToAdmin escalates an incident to admin level
func EscalateIncidentToAdmin(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.EscalateIncidentToAdmin(uint(intID), user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Incident escalated to admin", 200)
}

// EscalateIncidentToQRF escalates an incident into the shared QRF queue
func EscalateIncidentToQRF(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	inc, err := usecase.EscalateIncidentToQRF(uint(intID), user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Incident escalated to QRF", 200)
}

// GetQRFEscalationQueue returns unclaimed incidents escalated to QRF
func GetQRFEscalationQueue(w http.ResponseWriter, r *http.Request) {
	incidents, err := usecase.GetQRFEscalationQueue(req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "QRF escalation queue retrieved", 200)
}

// ReassignIncident puts an incident into a role's shared queue (qrf,
// access_control, crowd_control, surveillance, traffic) — a function, not a
// permanent organizational Unit.
func ReassignIncident(w http.ResponseWriter, r *http.Request) {
	var reqBody ReassignIncidentRequest
	req.GetRequestBody(r, &reqBody)
	user := req.GetLoggedInUser(r)
	item, _ := req.GetRequestParams(r, "incident_id")
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid incident id", http.StatusBadRequest)
		return
	}
	if reqBody.Role == "" {
		req.SendSuccessResponse(w, false, nil, "role is required", http.StatusBadRequest)
		return
	}
	inc, err := usecase.ReassignIncidentToRole(uint(intID), reqBody.Role, user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, inc, "Incident reassigned", 200)
}

// GetRoleEscalationQueue returns the shared, unclaimed queue for one of the
// 4 non-QRF field-response roles a Gideon can now reassign into.
func GetRoleEscalationQueue(w http.ResponseWriter, r *http.Request) {
	role, _ := req.GetRequestParams(r, "role")
	incidents, err := usecase.GetRoleEscalationQueue(role, req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, incidents, "Role escalation queue retrieved", 200)
}

// GetRecurringRiskPatterns returns rising-incident zones and repeat
// person/vehicle subjects computed from real incident history — the
// pattern-detection view M&E/Admin use for risk assessment.
// GetAllIncidentsForExport backs the Admin-wide Export Incidents screen.
// Unlike GetUserIncidents (self/unassigned-scoped), this returns the full
// authorized dataset — access is gated by the route's
// AuthMiddlewareAdminOrGideonOrMonitoring, not a per-row owner filter.
// GetIncidentByID lets a notification tap (B13b) deep-link straight to one
// exact incident, without already knowing which operation it's on.
func GetIncidentByID(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "incident_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid incident ID", http.StatusBadRequest)
		return
	}
	incident, err := usecase.GetIncidentByIDFor(uint(intID), req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Incident not found", http.StatusNotFound)
		return
	}
	req.SendSuccessResponse(w, true, incident, "Incident retrieved", http.StatusOK)
}

func GetAllIncidentsForExport(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	status := query.Get("status")
	severity := query.Get("severity")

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
		// G8: a bare date parses as that day's midnight (00:00:00), and the
		// usecase compares created_at <= to - so without this, "to=2026-09-21"
		// excluded every report actually filed ON the 21st, only including
		// ones from before it started. Extend to the very last instant of
		// that calendar day instead.
		t = t.Add(24*time.Hour - time.Nanosecond)
		to = &t
	}

	incidents, err := usecase.GetAllIncidentsForExport(req.GetLoggedInUser(r), status, severity, from, to)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	// An export copies every report out of the system: record who did it and
	// with which filters. Only counts and filters are logged, not the reports.
	actor := req.GetLoggedInUser(r)
	userrepo.UpdateAuditLogAbout(actor, 0, "incident_export", exportAuditText(actor, len(incidents), status, severity, query.Get("from"), query.Get("to")))
	req.SendSuccessResponse(w, true, incidents, "Incidents retrieved", http.StatusOK)
}

// exportAuditText is the audit sentence for an incident export.
func exportAuditText(actor userModel.Users, count int, status, severity, from, to string) string {
	var filters []string
	if status != "" {
		filters = append(filters, "status "+status)
	}
	if severity != "" {
		filters = append(filters, "severity "+severity)
	}
	if from != "" {
		filters = append(filters, "from "+from)
	}
	if to != "" {
		filters = append(filters, "to "+to)
	}
	text := fmt.Sprintf("%s exported %d incident report(s)", actor.AuditName(), count)
	if len(filters) > 0 {
		text += " (" + strings.Join(filters, ", ") + ")"
	}
	return text
}

// LeadershipGroupMember is one member of a team-lead's group, for display.
type LeadershipGroupMember struct {
	UserID uint   `json:"user_id"`
	Name   string `json:"name"`
	IsLead bool   `json:"is_lead"`
}

// LeadershipGroup is one (operation, role) group the caller currently leads,
// with its full membership and every incident filed by that membership on
// that operation — the data behind a "what's happening in my group" screen.
type LeadershipGroup struct {
	OperationID   uint                    `json:"operation_id"`
	OperationName string                  `json:"operation_name"`
	Role          string                  `json:"role"`
	Members       []LeadershipGroupMember `json:"members"`
	Incidents     []model.Incident        `json:"incidents"`
}

// GetMyLeadershipDashboard returns every operation+role group the logged-in
// user currently leads (see SetRosterLead), along with that group's members
// and every incident any of them filed on that operation. Open to any
// authenticated user — it only ever returns the caller's own leaderships,
// so no elevated role is needed to call it.
func GetMyLeadershipDashboard(w http.ResponseWriter, r *http.Request) {
	actor := req.GetLoggedInUser(r)

	leaderships, err := specialRolesUsecase.GetMyLeadershipGroups(actor.ID)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	groups := make([]LeadershipGroup, 0, len(leaderships))
	for _, lead := range leaderships {
		operationName := ""
		if lead.Operation != nil {
			operationName = lead.Operation.Name
		}

		memberRows, err := specialRolesUsecase.GetGroupMembers(lead.OperationID, lead.Role)
		if err != nil {
			log.Println("internal server error:", err)
			req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
			return
		}

		members := make([]LeadershipGroupMember, 0, len(memberRows))
		memberIds := make([]uint, 0, len(memberRows))
		for _, m := range memberRows {
			name := ""
			if m.User != nil {
				name = m.User.Firstname + " " + m.User.Lastname
			}
			members = append(members, LeadershipGroupMember{UserID: m.UserID, Name: name, IsLead: m.IsLead})
			memberIds = append(memberIds, m.UserID)
		}

		incidents, err := usecase.GetIncidentsByOperationAndCreators(lead.OperationID, memberIds)
		if err != nil {
			log.Println("internal server error:", err)
			req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
			return
		}

		groups = append(groups, LeadershipGroup{
			OperationID:   lead.OperationID,
			OperationName: operationName,
			Role:          string(lead.Role),
			Members:       members,
			Incidents:     incidents,
		})
	}

	req.SendSuccessResponse(w, true, groups, "leadership groups retrieved", http.StatusOK)
}

// OversightTeams is the M&E / Admin "My Team" overview: the M&E team itself, and every team
// on every running operation. Names only, read-only.
type OversightTeams struct {
	MonitoringTeam  []specialRolesUsecase.OversightMember `json:"monitoring_team"`
	OperationGroups []specialRolesUsecase.OversightGroup  `json:"operation_groups"`
}

// GetOversightTeams serves the overview above. Router-restricted to Admin and M&E.
func GetOversightTeams(w http.ResponseWriter, r *http.Request) {
	team, err := specialRolesUsecase.GetMonitoringTeam()
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	groups, err := specialRolesUsecase.GetOversightTeams(req.GetLoggedInUser(r))
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, OversightTeams{MonitoringTeam: team, OperationGroups: groups}, "teams retrieved", http.StatusOK)
}

// GetMyTeammates returns every operation+role group the logged-in user is on
// the roster of (lead or not) with that group's members, so a plain team
// member can see who they are working with. Unlike GetMyLeadershipDashboard
// it carries no incidents — those stay lead-only. Only ever returns the
// caller's own groups, so any authenticated user may call it.
func GetMyTeammates(w http.ResponseWriter, r *http.Request) {
	actor := req.GetLoggedInUser(r)

	rosterGroups, err := specialRolesUsecase.GetMyRosterGroups(actor.ID)
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}

	groups := make([]LeadershipGroup, 0, len(rosterGroups))
	for _, g := range rosterGroups {
		operationName := ""
		if g.Operation != nil {
			operationName = g.Operation.Name
		}

		memberRows, err := specialRolesUsecase.GetGroupMembers(g.OperationID, g.Role)
		if err != nil {
			log.Println("internal server error:", err)
			req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
			return
		}

		members := make([]LeadershipGroupMember, 0, len(memberRows))
		for _, m := range memberRows {
			name := ""
			if m.User != nil {
				name = m.User.Firstname + " " + m.User.Lastname
			}
			members = append(members, LeadershipGroupMember{UserID: m.UserID, Name: name, IsLead: m.IsLead})
		}

		groups = append(groups, LeadershipGroup{
			OperationID:   g.OperationID,
			OperationName: operationName,
			Role:          string(g.Role),
			Members:       members,
			Incidents:     []model.Incident{},
		})
	}

	req.SendSuccessResponse(w, true, groups, "teammate groups retrieved", http.StatusOK)
}

func GetRecurringRiskPatterns(w http.ResponseWriter, r *http.Request) {
	report, err := usecase.GetRecurringRiskPatterns(req.GetLoggedInUser(r))
	if err != nil {
		log.Println("internal server error:", err)
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, report, "Recurring risk patterns retrieved successfully", http.StatusOK)
}
