package usecase

import (
	"fmt"
	"log"
	"math"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	"github.com/ksf-service/pkg/incident/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	ruleEngine "github.com/ksf-service/pkg/rule_engine/usecase"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	unitModel "github.com/ksf-service/pkg/units/model"
	unitsUsecase "github.com/ksf-service/pkg/units/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/geo"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm/clause"
)

// nearestOperationRadiusKm bounds how far an incident's reported location can
// be from an operation's zone and still be considered "at" that operation,
// when more than one operation is active at once and geo-matching is needed
// to disambiguate between them.
const nearestOperationRadiusKm = 15.0

// rosterRoleFor returns the reporting user's actual operational role, for
// recording them on an operation's roster — "" if they hold no role worth
// recording (e.g. Admin, Team Member). Checks membership against
// userModel.OperationalRoles, the single canonical list of real operational
// roles, rather than a separately-typed copy of the same role set.
func rosterRoleFor(user userModel.Users) specialRolesModel.SpecialRole {
	for _, ur := range user.Roles {
		if ur.Role == nil {
			continue
		}
		if userModel.IsOperationalRole(ur.Role.Name) {
			return specialRolesModel.SpecialRole(ur.Role.Name)
		}
	}
	return ""
}

// fieldRosterRoles are the field/operational roles whose authority to file a
// report is tied to an actual roster assignment on a live operation — not a
// permanent, system-wide label. Deliberately excludes Gideon (already
// scoped separately to the operation they command), Unit Head (permanent,
// unit-based, out of scope here), and Monitoring/M&E (exempt like Admin —
// M&E needs to see and evaluate across every operation, not just one it's
// rostered to).
var fieldRosterRoles = []userModel.Role{
	userModel.ROLE_ACCESS_CONTROL,
	userModel.ROLE_SURVEILLANCE,
	userModel.ROLE_CROWD_CONTROL,
	userModel.ROLE_QUICK_RESPONSE,
	userModel.ROLE_TRAFFIC_UNIT,
	userModel.ROLE_TRANSPORT_LEAD,
	userModel.ROLE_TRANSPORT_DISPATCHER,
	userModel.ROLE_TRANSPORT_COORDINATOR,
	userModel.ROLE_TRANSPORT_CONDUCTOR,
}

// isFieldRosterRole reports whether user holds one of fieldRosterRoles.
func isFieldRosterRole(user userModel.Users) bool {
	for _, ur := range user.Roles {
		if ur.Role == nil {
			continue
		}
		for _, r := range fieldRosterRoles {
			if ur.Role.Name == r {
				return true
			}
		}
	}
	return false
}

// fieldRosterActiveOperationIds returns the ids of every active operation
// userId is currently rostered to (via any special_role_assignment row,
// whether auto-recorded from a past report or manually assigned by Admin) —
// the set a field officer's own report is allowed to attach to.
func fieldRosterActiveOperationIds(userId uint) ([]uint, error) {
	var ids []uint
	if err := database.GetDB().
		Table("special_role_assignments").
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id").
		Where("special_role_assignments.user_id = ? AND operations.status = ?", userId, operationsModel.OperationStatusActive).
		Distinct().
		Pluck("special_role_assignments.operation_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// attachActiveOperation auto-detects which live Operation an incoming report
// belongs to, so Gideon's per-operation report compilation (SendOperationReport)
// actually has incidents to show instead of always coming back empty, and so
// Admin/M&E can pull up a real roster of who served on an operation. Only
// runs when the caller didn't already specify an operation. If there's
// exactly one active operation, that's an unambiguous match. If there's more
// than one, it narrows by distance between the incident's reported location
// and each operation's zone — and if it still can't tell them apart
// confidently, it leaves the report unlinked rather than guessing wrong.
//
// For a field-roster role (access control, surveillance, crowd control,
// QRF, traffic, transport), the candidate set is narrowed to only the
// operation(s) they're actually rostered to right now — ReportIncident
// already refuses to file their report at all if that set is empty, so this
// never falls back to matching against every active operation system-wide
// the way it does for everyone else.
func attachActiveOperation(incident *model.Incident, user userModel.Users) {
	if incident.OperationId != nil {
		return
	}

	db := database.GetDB()
	var activeOps []operationsModel.Operations

	if isFieldRosterRole(user) {
		rosterOpIds, err := fieldRosterActiveOperationIds(user.ID)
		if err != nil || len(rosterOpIds) == 0 {
			return
		}
		if err := db.Preload("OperationalZone").
			Where("id IN ? AND status = ?", rosterOpIds, operationsModel.OperationStatusActive).
			Find(&activeOps).Error; err != nil || len(activeOps) == 0 {
			return
		}
	} else if err := db.Preload("OperationalZone").
		Where("status = ?", operationsModel.OperationStatusActive).
		Find(&activeOps).Error; err != nil || len(activeOps) == 0 {
		return
	}

	var matchedId uint

	if len(activeOps) == 1 {
		matchedId = activeOps[0].ID
	} else if incident.IncidentLocation != nil &&
		(incident.IncidentLocation.Latitude != 0 || incident.IncidentLocation.Longitude != 0) {
		// Multiple operations are live at once — geo-match against the
		// report's location, since that's the only signal available to
		// disambiguate between them.
		var nearestId uint
		nearestDistance := math.MaxFloat64
		matches := 0
		for _, op := range activeOps {
			if op.OperationalZone == nil {
				continue
			}
			dist := geo.HaversineKm(
				incident.IncidentLocation.Latitude, incident.IncidentLocation.Longitude,
				op.OperationalZone.Latitude, op.OperationalZone.Longitude,
			)
			if dist <= nearestOperationRadiusKm {
				matches++
				if dist < nearestDistance {
					nearestDistance = dist
					nearestId = op.ID
				}
			}
		}
		// If exactly one operation's zone is within range, that's our match.
		// If zero or several overlap within range, it's genuinely ambiguous
		// — leaving it unset beats silently tagging the wrong operation.
		if matches == 1 {
			matchedId = nearestId
		}
	}

	if matchedId == 0 {
		return
	}

	id := matchedId
	incident.OperationId = &id

	if role := rosterRoleFor(user); role != "" {
		specialRolesUsecase.EnsureOperationRosterEntry(user.ID, role, matchedId)
	}
}

// gideonOperationIds returns the ids of every operation actor commands as
// Gideon — used to scope a Gideon's incident authority (visibility, closing,
// escalating, reassigning) to the operation(s) they're actually assigned to,
// instead of system-wide. A Gideon previously bypassed every one of these
// checks unconditionally, identical to Admin, with no link back to which
// operation they actually command. Only counts ACTIVE operations — the
// moment an operation ends (completed/archived/cancelled), a Gideon's
// authority over it ends immediately too, even if they're still commanding
// a different, still-active operation. Previously counted every operation
// ever assigned to them regardless of status, so a Gideon kept authority
// over an operation's incidents/escalations forever, even after it ended.
func gideonOperationIds(actor userModel.Users) ([]uint, error) {
	var ids []uint
	if err := database.GetDB().Model(&operationsModel.Operations{}).
		Where("gideon_id = ? AND status = ?", actor.ID, operationsModel.OperationStatusActive).
		Pluck("id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// isIncidentInGideonScope reports whether incident belongs to an operation
// actor commands as Gideon. An incident with no linked operation is never in
// scope — Gideon's authority here is per-operation, not a fallback for
// unlinked reports.
func isIncidentInGideonScope(incident model.Incident, actor userModel.Users) (bool, error) {
	if incident.OperationId == nil {
		return false, nil
	}
	opIds, err := gideonOperationIds(actor)
	if err != nil {
		return false, err
	}
	for _, id := range opIds {
		if id == *incident.OperationId {
			return true, nil
		}
	}
	return false, nil
}

// notifyNewReport alerts the relevant unit head(s) of the submitting user's unit(s)
// plus every Gideon, since Gideon receives reports from every unit.
func notifyNewReport(incident model.Incident, creator userModel.Users) {
	db := database.GetDB()
	recipients := map[uint]bool{}

	var unitIds []uint
	db.Model(&unitModel.UserUnits{}).Where("user_id = ?", creator.ID).Pluck("unit_id", &unitIds)
	if len(unitIds) > 0 {
		var headIds []uint
		db.Model(&unitModel.Units{}).Where("id IN ? AND unit_head_id IS NOT NULL", unitIds).Pluck("unit_head_id", &headIds)
		for _, id := range headIds {
			recipients[id] = true
		}
	}

	var gideonIds []uint
	db.Model(&userModel.UserRoles{}).
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name = ?", userModel.ROLE_GIDEON).
		Pluck("user_roles.user_id", &gideonIds)
	for _, id := range gideonIds {
		recipients[id] = true
	}

	incidentId := uint(incident.ID)
	for id := range recipients {
		notificationsUsecase.CreateNotification(id, notificationsModel.NotifNewReport,
			"New report submitted", fmt.Sprintf("%s %s submitted a new %s report", creator.Firstname, creator.Lastname, incident.Type),
			"incident", &incidentId)
	}
}

// reportTypeRoleMap maps a submitting user's role to one of the report
// categories named in the requirements doc. Key set should match
// userModel.OperationalRoles (the canonical operational-role list) — it's
// kept as its own map rather than derived from that list because the values
// here are bespoke per-role category strings (e.g. all 4 Transport roles
// collapse to one "transport" category), not a mechanical transform of the
// role name. init() below checks the two lists stay in sync.
var reportTypeRoleMap = map[userModel.Role]string{
	userModel.ROLE_ACCESS_CONTROL:        model.ReportTypeAccessControl,
	userModel.ROLE_SURVEILLANCE:          model.ReportTypeSurveillance,
	userModel.ROLE_CROWD_CONTROL:         model.ReportTypeCrowdControl,
	userModel.ROLE_QUICK_RESPONSE:        model.ReportTypeQRF,
	userModel.ROLE_TRAFFIC_UNIT:          model.ReportTypeTraffic,
	userModel.ROLE_MONITORING:            model.ReportTypeME,
	userModel.ROLE_GIDEON:                model.ReportTypeGideon,
	userModel.ROLE_UNIT_HEAD:             model.ReportTypeUnitHead,
	userModel.ROLE_TRANSPORT_LEAD:        model.ReportTypeTransport,
	userModel.ROLE_TRANSPORT_DISPATCHER:  model.ReportTypeTransport,
	userModel.ROLE_TRANSPORT_COORDINATOR: model.ReportTypeTransport,
	userModel.ROLE_TRANSPORT_CONDUCTOR:   model.ReportTypeTransport,
}

func init() {
	for _, role := range userModel.OperationalRoles {
		if _, ok := reportTypeRoleMap[role]; !ok {
			log.Printf("WARNING: role %q is in userModel.OperationalRoles but has no reportTypeRoleMap entry; its reports will fall back to %q", role, model.ReportTypeGeneral)
		}
	}
}

// reportTypeFromRole maps a submitting user's role to its report category,
// best-effort. Falls back to model.ReportTypeGeneral for any role with no
// specific category (e.g. Admin, or a role added to the system after
// reportTypeRoleMap was last updated) — a real enum value rather than "",
// which the report_type column used to reject outright, causing the save to
// fail silently for any unmapped role. Adding a new role to
// reportTypeRoleMap is still worth doing (it categorizes their reports
// properly), but forgetting to degrades safely instead of losing the report.
func reportTypeFromRole(user userModel.Users) string {
	for _, ur := range user.Roles {
		if ur.Role == nil {
			continue
		}
		if rt, ok := reportTypeRoleMap[ur.Role.Name]; ok {
			return rt
		}
	}
	return model.ReportTypeGeneral
}

// IncidentUseCase handles business logic
func ReportIncident(incident model.Incident, user userModel.Users) (model.Incident, error) {
	incident.Creator = &user
	db := database.GetDB()

	// Denormalize the submitting user's unit onto the report at submission time
	// (Report Submission Requirements, section 19) rather than relying on the
	// user's current unit membership, which can change after the fact.
	if incident.Unit == "" {
		var unitName string
		db.Table("units").
			Joins("JOIN user_units ON user_units.unit_id = units.id").
			Where("user_units.user_id = ?", user.ID).
			Limit(1).
			Pluck("units.name", &unitName)
		incident.Unit = unitName
	}

	// Default report_type from the submitter's role when the client didn't
	// explicitly pick one (the unit-typed report screens do; older/other
	// callers don't) — best-effort so every report ends up categorized.
	if incident.ReportType == "" {
		incident.ReportType = reportTypeFromRole(user)
	}
	if incident.Title == "" {
		incident.Title = incident.Type
	}

	// A field-roster role's authority to file at all is tied to actually
	// being rostered to a live operation right now — not just holding the
	// permanent role label. Only enforced when the client didn't already
	// pin an explicit operation_id (an operation-scoped screen that already
	// knows which operation it's filing against skips this check).
	if incident.OperationId == nil && isFieldRosterRole(user) {
		rosterOpIds, err := fieldRosterActiveOperationIds(user.ID)
		if err != nil {
			return model.Incident{}, err
		}
		if len(rosterOpIds) == 0 {
			return model.Incident{}, fmt.Errorf("you are not currently rostered to an active operation — contact your administrator before filing a report")
		}
	}

	attachActiveOperation(&incident, user)

	if incident.AssignedTo != 0 {
		role := userModel.UserRoles{ID: incident.AssignedTo}
		err := db.Find(&role)
		if err.Error != nil {
			return model.Incident{}, exception.HandleDBError(err.Error)
		}
		if err.RowsAffected == 0 {
			return model.Incident{}, fmt.Errorf("invalid assignment role found")
		}
	}

	pendingMediaUpload := incident.MediaURLs
	incident.MediaURLs = ""

	if err := db.Save(&incident).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}

	if pendingMediaUpload != "" {
		// Runs after the row is saved and incident.ID is assigned, and only
		// ever touches its own local dbInc copy — never the shared incident
		// struct above — so it can't race the save that just happened. It
		// re-fetches by ID and checks that lookup's error before saving
		// (mirrors AttachMediaToIncident's fix): saving a zero-valued struct
		// on a failed lookup would otherwise make GORM Create an orphan row.
		incidentID := incident.ID
		go func() {
			log.Println("=============== uploading to s3 media in go routine ===========")
			// Same fix as AttachMediaToIncident: pendingMediaUpload arrives as
			// a "data:<mime>;base64,...." URI and must be decoded before
			// upload — passing the base64 TEXT itself as the file bytes (the
			// prior behavior here) produced an S3 object containing the
			// encoded string instead of a real image/video, and always
			// tagged it "image/jpeg" regardless of the actual media type.
			data, contentType, err := misc.ParseBase64Image(pendingMediaUpload)
			if err != nil {
				fmt.Println("Error parsing base64 media for incident:", err)
				return
			}
			link, err := misc.UploadItemToS3(data, contentType, map[string]string{
				"path_prefix": "incident_media/",
			})
			if err != nil {
				fmt.Println("Error uploading media to S3:", err)
				return
			}
			fmt.Println("media uploaded successfully:", link)

			var dbInc model.Incident
			if err := db.First(&dbInc, incidentID).Error; err != nil {
				fmt.Println("Error loading incident before attaching media:", err)
				return
			}
			dbInc.MediaURLs = link
			if err := db.Save(&dbInc).Error; err != nil {
				fmt.Println("Error saving incident media URL:", err)
			}
		}()
	}

	// Trigger Rule Engine Processing asynchronously
	go ruleEngine.ProcessRules(incident)

	notifyNewReport(incident, user)
	if incident.AssignedTo != 0 {
		incidentId := uint(incident.ID)
		notificationsUsecase.CreateNotification(incident.AssignedTo, notificationsModel.NotifNewAssignment,
			"New report assigned to you", fmt.Sprintf("A %s report has been assigned to you", incident.Type), "incident", &incidentId)
	}

	return incident, nil
}

// GetIncidents returns incidents assigned to the caller, plus every
// still-unassigned incident. Previously compared `assigned_to` (a user id)
// against `role.ID` — the user_roles junction row's own primary key, not
// the caller's user id or a role-type id — so the "assigned to me" half of
// this query never matched anything real; live-tested and confirmed a QRF
// user's own accepted incident did not appear in their "my incidents" list.
func GetIncidents(user userModel.Users) ([]model.Incident, error) {
	db := database.GetDB()
	var incidents []model.Incident

	// Admin and Monitoring/M&E see every incident system-wide, unfiltered —
	// unlike every other role, neither is tied to a single operation:
	// Admin has org-wide authority by design, and M&E's whole job is
	// cross-operation performance/quality evaluation, which requires seeing
	// completed and in-progress reports from every operation, not just one.
	if userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(user, userModel.ROLE_MONITORING) {
		if err := db.Preload(clause.Associations).Find(&incidents).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		return incidents, nil
	}

	// A Gideon commands one operation (or a small few) at a time and needs
	// oversight of everything happening on it, not just reports personally
	// assigned to them — the general "assigned to me or unassigned" feed
	// below understated their own command dashboard. Plus anything actually
	// assigned to them directly, in case it hasn't been linked to an
	// operation yet.
	if userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) {
		opIds, err := gideonOperationIds(user)
		if err != nil {
			return nil, err
		}
		q := db.Preload(clause.Associations)
		if len(opIds) > 0 {
			q = q.Where("assigned_to = ? OR operation_id IN ?", user.ID, opIds)
		} else {
			q = q.Where("assigned_to = ?", user.ID)
		}
		if err := q.Find(&incidents).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		return incidents, nil
	}

	err := db.Preload(clause.Associations).
		Where("assigned_to = ? OR assigned_to = 0", user.ID).
		Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// GetIncidentsByOperationAndCreators returns every incident filed on
// operationId by any of creatorIds — the incident feed behind a team lead's
// "what's happening in my group" dashboard. Authorization (that the caller
// is actually entitled to see this specific group) is enforced by the
// handler, not here: this is a plain data query once that's established.
func GetIncidentsByOperationAndCreators(operationId uint, creatorIds []uint) ([]model.Incident, error) {
	if operationId == 0 || len(creatorIds) == 0 {
		return nil, nil
	}
	var incidents []model.Incident
	if err := database.GetDB().Preload(clause.Associations).
		Where("operation_id = ? AND creator_id IN ?", operationId, creatorIds).
		Order("created_at DESC").
		Find(&incidents).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// GetAllIncidentsForExport returns every incident in the system, optionally
// narrowed by status/severity/date-range — for Admin-wide reporting (the
// Export Incidents screen), not the "my incidents" feed GetIncidents backs.
// GetIncidents' `assigned_to = caller OR assigned_to = 0` filter is correct
// for "what's in my queue" but wrong for an admin-wide export: it silently
// drops every incident assigned to someone else, understating the real
// dataset. This has no such filter — authorization (who may call it at all)
// is enforced by the route's AuthMiddlewareAdminOrGideonOrMonitoring, not by
// scoping rows to the caller, since an org-wide export is the whole point.
func GetAllIncidentsForExport(status, severity string, from, to *time.Time) ([]model.Incident, error) {
	db := database.GetDB().Model(&model.Incident{})
	if status != "" {
		db = db.Where("status = ?", status)
	}
	if severity != "" {
		db = db.Where("severity = ?", severity)
	}
	if from != nil {
		db = db.Where("created_at >= ?", from)
	}
	if to != nil {
		db = db.Where("created_at <= ?", to)
	}
	var incidents []model.Incident
	if err := db.Preload(clause.Associations).Order("created_at DESC").Find(&incidents).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// GetIncidentsByUserID returns incidents created by a specific user id.
// Had no ownership check at all — any authenticated user could read any
// other user's incident reports by iterating IDs. AuthorizeActingOnUser's
// self-allowance only fires for Unit Head actors (it's written for a
// manager acting on someone else, not a plain reporter reading their own
// data), so a plain user reading their own incidents needs an explicit
// check before falling back to that shared Admin/Gideon/unit-head rule for
// reading someone else's.
func GetIncidentsByUserID(userID uint, actor userModel.Users) ([]model.Incident, error) {
	if actor.ID != userID {
		if err := userUsecase.AuthorizeActingOnUser(actor, userID); err != nil {
			return nil, err
		}
	}
	db := database.GetDB()
	var incidents []model.Incident
	err := db.Preload(clause.Associations).
		Where("creator_id = ?", userID).
		Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// authorizeCloseIncident enforces that an incident can only be closed by the
// reporter's own Unit Head, by Admin unconditionally, by the Gideon who
// commands the operation the incident belongs to, or by the QRF officer it
// is actually assigned to. Admin bypasses unconditionally, including on a
// report they filed themselves, since they're already the top of the
// escalation chain; Gideon gets the same bypass but only within their own
// operation (see isIncidentInGideonScope) — Gideon previously bypassed this
// unconditionally too, identical to Admin, letting any Gideon close any
// incident anywhere in the system regardless of which operation it belonged
// to. Quick Response does NOT get an unconditional
// bypass: a QRF member must be the incident's own AssignedTo responder (the
// same rule authorizeQRFAssignee applies to En Route/On Scene/Note/Media) —
// otherwise any quick_response account could close any other responder's
// active incident, including one they never accepted, purely by holding the
// role. This previously granted QRF an unconditional bypass identical to
// Admin/Gideon's; live-tested and confirmed an unassigned QRF account could
// close an incident assigned to a different QRF account.
func authorizeCloseIncident(incident model.Incident, actor userModel.Users) error {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	if userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) {
		inScope, err := isIncidentInGideonScope(incident, actor)
		if err != nil {
			return err
		}
		if inScope {
			return nil
		}
	}
	if userUsecase.CallerHasRole(actor, userModel.ROLE_QUICK_RESPONSE) {
		if incident.AssignedTo == 0 || incident.AssignedTo != actor.ID {
			return fmt.Errorf("you can only close an incident assigned to you")
		}
		return nil
	}
	if actor.ID == incident.CreatorId {
		return fmt.Errorf("you cannot close your own report — your unit head or the team it was escalated to must close it")
	}
	isHead, err := unitsUsecase.IsUserMemberOfUnitsHeadedBy(actor.ID, incident.CreatorId)
	if err != nil {
		return err
	}
	if isHead {
		return nil
	}
	// This operation's team lead for whatever role the reporter is actually
	// serving under on this operation — separate from, and independent of,
	// the permanent Unit Head check above (a different person can hold this
	// per operation). An incident with no linked operation has no such lead.
	if incident.OperationId != nil {
		isOperationLead, err := specialRolesUsecase.IsRosterLeadOfReporter(*incident.OperationId, actor.ID, incident.CreatorId)
		if err != nil {
			return err
		}
		if isOperationLead {
			return nil
		}
	}
	return fmt.Errorf("only the reporter's unit head or team lead for this operation, admin, gideon, or the assigned quick response responder can close this incident")
}

func UpdateIncidentStatus(id uint, status string, actor userModel.Users) error {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, id)
	if err.Error != nil {
		return exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return fmt.Errorf("invalid incident id found")
	}
	// A Closed incident is a closed record — without this, any authenticated
	// caller could reopen it by setting a non-closing status (the closing-only
	// authorization check below never applies to that case) since nothing
	// checked the incident's current status, only the requested one.
	if incident.Status == "Closed" {
		return fmt.Errorf("incident is already closed")
	}

	// Was scoped to ReportTypeAccessControl only — every other report type
	// could be closed/resolved by any authenticated caller (this route has
	// no role gate at all beyond being logged in), including the reporter
	// closing their own report. Applies to every type now.
	closing := status == "Closed" || status == "Resolved"
	if closing && incident.CreatorId != 0 {
		if err := authorizeCloseIncident(incident, actor); err != nil {
			return err
		}
	}

	incident.Status = status
	err = db.Save(&incident)
	if err.Error != nil {
		return exception.HandleDBError(err.Error)
	}
	return nil
}

func UpdateIncidentDetails(id uint, actionTaken string, user userModel.Users, outcome string) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, id)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("invalid assignment role found")
	}

	// Had no authorization check at all — any authenticated user could
	// overwrite another responder's ActionTaken/Outcome/NameOfResponder on
	// any incident. Allow the incident's own assigned responder (set by
	// AcceptIncident) in addition to AuthorizeActingOnUser's usual
	// self/Admin/Gideon/reporter's-unit-head rule.
	if incident.AssignedTo == 0 || incident.AssignedTo != user.ID {
		if err := userUsecase.AuthorizeActingOnUser(user, incident.CreatorId); err != nil {
			return model.Incident{}, err
		}
	}

	incident.ActionTaken = actionTaken
	incident.NameOfResponder = user.Firstname + " " + user.Lastname
	incident.Outcome = outcome
	err = db.Save(&incident)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	return incident, nil
}

func GetQRFAssignedIncidents(userID uint) ([]model.Incident, error) {
	db := database.GetDB()
	var incidents []model.Incident
	err := db.Preload(clause.Associations).
		Where("assigned_to = ? AND status != ?", userID, "Closed").
		Order("created_at DESC").
		Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

func GetClosedTodayIncidents(userID uint) ([]model.Incident, error) {
	db := database.GetDB()
	startOfDay := time.Now().Truncate(24 * time.Hour)
	endOfDay := startOfDay.Add(24 * time.Hour)

	var incidents []model.Incident
	err := db.Preload(clause.Associations).
		Where("assigned_to = ? AND status = ? AND time_resolved >= ? AND time_resolved < ?",
			userID, "Closed", startOfDay, endOfDay).
		Order("time_resolved DESC").
		Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// AcceptIncident claims a shared QRF-queue incident for actor. Uses a
// conditional UPDATE (WHERE assigned_to = 0, plus escalated_to_qrf = 1 for
// non-Admin/Gideon actors) instead of read-then-write, so two QRF members
// accepting the same incident at nearly the same time can't both succeed —
// whichever UPDATE actually flips assigned_to away from 0 wins, and the
// loser gets a clear "already claimed" error instead of silently
// overwriting the winner's claim.
//
// A QRF member could previously accept ANY unassigned incident, escalated
// or not — bypassing EscalateIncidentToQRF's own role restriction on who
// may push a report into the QRF queue in the first place. The
// escalated_to_qrf condition below is evaluated by the database as part of
// the same atomic UPDATE, not as a separate read beforehand, so it can't be
// raced or bypassed by a client-supplied flag. Admin keeps its existing
// unconditional ability to assign any unassigned incident; Gideon's bypass
// is scoped to incidents on an operation they command (or, like everyone
// else, anything already in the shared QRF queue) — Gideon previously had
// the same unconditional bypass as Admin here too, letting any Gideon claim
// any unassigned incident anywhere, not just their own operation's.
func AcceptIncident(incidentID uint, actor userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	now := time.Now()

	// status != 'Closed' closes the one gap the assigned_to=0 condition alone
	// didn't cover: an incident closed directly (e.g. by the reporter's Unit
	// Head) without ever going through Escalate/Accept still has
	// assigned_to = 0, so Admin's unconditional bypass below could otherwise
	// "accept" an already-closed record.
	query := db.Model(&model.Incident{}).Where("id = ? AND assigned_to = 0 AND status != ?", incidentID, "Closed")
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		// unconditional
	} else if userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) {
		opIds, err := gideonOperationIds(actor)
		if err != nil {
			return model.Incident{}, err
		}
		if len(opIds) > 0 {
			query = query.Where("escalated_to_qrf = ? OR operation_id IN ?", true, opIds)
		} else {
			query = query.Where("escalated_to_qrf = ?", true)
		}
	} else if categories := actorRoleCategories(actor); len(categories) > 0 {
		// A field-response role (access_control, surveillance, crowd_control,
		// traffic) may claim an incident reassigned into their own role's
		// queue, the same way a QRF member claims from escalated_to_qrf.
		query = query.Where("escalated_to_qrf = ? OR escalated_role IN ?", true, categories)
	} else {
		query = query.Where("escalated_to_qrf = ?", true)
	}

	result := query.Updates(map[string]interface{}{
		"qrf_status":    "Accepted",
		"time_accepted": now,
		"assigned_by":   actor.ID,
		"assigned_to":   actor.ID,
	})
	if result.Error != nil {
		return model.Incident{}, exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		var incident model.Incident
		if err := db.First(&incident, incidentID).Error; err != nil {
			return model.Incident{}, fmt.Errorf("incident not found")
		}
		if incident.AssignedTo != 0 {
			return model.Incident{}, fmt.Errorf("incident already claimed by another responder")
		}
		if incident.Status == "Closed" {
			return model.Incident{}, fmt.Errorf("incident is already closed")
		}
		return model.Incident{}, fmt.Errorf("incident is not in your role's queue")
	}

	var incident model.Incident
	if err := db.First(&incident, incidentID).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}
	return incident, nil
}

// authorizeQRFAssignee enforces that only the QRF officer an incident is
// actually assigned to (via AcceptIncident) — or Admin/Gideon — may act on
// it. Had no check at all: any QRF member, not just the one who accepted
// it, could mark a different officer's active incident en route/on scene,
// append notes, or attach media to it.
func authorizeQRFAssignee(incident model.Incident, actor userModel.Users) error {
	// A Closed incident is a closed record — this applies even to Admin/Gideon,
	// since it's a state-validity check, not a who's-allowed-to-act check.
	// Previously nothing here checked status at all, so en-route/on-scene/
	// note/media actions could still be posted onto an incident after it was
	// already resolved.
	if incident.Status == "Closed" {
		return fmt.Errorf("incident is already closed")
	}
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	if userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) {
		inScope, err := isIncidentInGideonScope(incident, actor)
		if err != nil {
			return err
		}
		if inScope {
			return nil
		}
	}
	if incident.AssignedTo == 0 || incident.AssignedTo != actor.ID {
		return fmt.Errorf("you can only act on an incident assigned to you")
	}
	return nil
}

func MarkEnRoute(incidentID uint, actor userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}
	if err := authorizeQRFAssignee(incident, actor); err != nil {
		return model.Incident{}, err
	}

	now := time.Now()
	incident.QRFStatus = "EnRoute"
	incident.TimeEnRoute = &now

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	return incident, nil
}

func MarkOnScene(incidentID uint, actor userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}
	if err := authorizeQRFAssignee(incident, actor); err != nil {
		return model.Incident{}, err
	}

	now := time.Now()
	incident.QRFStatus = "OnScene"
	incident.TimeOnScene = &now

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	return incident, nil
}

func CloseIncident(incidentID uint, resolutionType string, notes string, actionTaken string, outcome string, user userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}
	if incident.Status == "Closed" {
		return model.Incident{}, fmt.Errorf("incident is already closed")
	}

	// This was a second, fully-functional close path that bypassed the
	// closing rule UpdateIncidentStatus enforces — a reporter could route
	// around the "your unit head must close it" requirement simply by
	// calling this endpoint instead. Applies to every report type, not just
	// access_control.
	if incident.CreatorId != 0 {
		if err := authorizeCloseIncident(incident, user); err != nil {
			return model.Incident{}, err
		}
	}

	now := time.Now()
	incident.Status = "Closed"
	incident.QRFStatus = "Completed"
	incident.TimeResolved = &now
	incident.ResolutionType = resolutionType
	incident.Notes = notes
	incident.ActionTaken = actionTaken
	incident.Outcome = outcome
	incident.NameOfResponder = user.Firstname + " " + user.Lastname

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	return incident, nil
}

func AddIncidentNote(incidentID uint, note string, actor userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}
	if err := authorizeQRFAssignee(incident, actor); err != nil {
		return model.Incident{}, err
	}

	if incident.Notes != "" {
		incident.Notes = incident.Notes + "\n" + time.Now().Format("2006-01-02 15:04:05") + ": " + note
	} else {
		incident.Notes = time.Now().Format("2006-01-02 15:04:05") + ": " + note
	}

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	return incident, nil
}

func AttachMediaToIncident(incidentID uint, mediaBase64 string, mediaType string, actor userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}
	if err := authorizeQRFAssignee(incident, actor); err != nil {
		return model.Incident{}, err
	}

	go func() {
		log.Println("=============== uploading incident media to s3 ===========")
		// mediaBase64 arrives as a "data:<mime>;base64,...." URI (matching
		// every other base64 upload path in this codebase, e.g. VIP member
		// photos) and must be decoded before upload — passing the base64
		// TEXT itself as the file bytes (the prior behavior here) produced
		// an S3 object containing the encoded string instead of a real
		// image/video, unreadable by any viewer.
		data, contentType, err := misc.ParseBase64Image(mediaBase64)
		if err != nil {
			fmt.Println("Error parsing base64 media for incident:", err)
			return
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "incident_media/",
		})
		if err != nil {
			fmt.Println("Error uploading media to S3:", err)
			return
		}
		fmt.Println("media uploaded successfully:", link)

		var dbInc model.Incident
		if err := db.First(&dbInc, incidentID).Error; err != nil {
			// If the incident is gone (or the lookup fails for any other
			// reason) dbInc stays zero-valued, and Save on a struct with no
			// primary key is treated by GORM as a Create — silently
			// inserting an orphan incident row instead of updating the
			// intended one. Bail out instead.
			fmt.Println("Error loading incident before attaching media:", err)
			return
		}
		if dbInc.MediaURLs != "" {
			dbInc.MediaURLs = dbInc.MediaURLs + "," + link
		} else {
			dbInc.MediaURLs = link
		}
		if err := db.Save(&dbInc).Error; err != nil {
			fmt.Println("Error saving incident media URLs:", err)
		}
	}()

	return incident, nil
}

func CalculateResponseDuration(incident model.Incident) time.Duration {
	if incident.TimeAccepted == nil {
		return 0
	}
	var startTime time.Time
	if incident.TimeAccepted.After(incident.CreatedAt) {
		startTime = *incident.TimeAccepted
	} else {
		startTime = incident.CreatedAt
	}

	if incident.TimeOnScene != nil {
		return incident.TimeOnScene.Sub(startTime)
	}
	if incident.TimeResolved != nil {
		return incident.TimeResolved.Sub(startTime)
	}
	return time.Since(startTime)
}

// GetIncidentsByUnitID returns incidents created by users in a specific
// unit. Had no ownership check at all — any authenticated user could read
// any unit's incident reports by iterating unit IDs. Admin/Gideon, or the
// unit's own head, only.
func GetIncidentsByUnitID(unitID uint, actor userModel.Users) ([]model.Incident, error) {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) && !userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) {
		isHead, err := unitsUsecase.IsUnitHeadOf(actor.ID, unitID)
		if err != nil {
			return nil, err
		}
		if !isHead {
			return nil, fmt.Errorf("you can only view incidents for a unit you head")
		}
	}
	db := database.GetDB()

	// First, get all user IDs belonging to this unit
	var userUnits []struct {
		UserId uint
	}
	err := db.Table("user_units").Select("user_id").Where("unit_id = ?", unitID).Find(&userUnits).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	if len(userUnits) == 0 {
		return []model.Incident{}, nil
	}

	// Extract user IDs
	var userIDs []uint
	for _, uu := range userUnits {
		userIDs = append(userIDs, uu.UserId)
	}

	// Get incidents created by these users
	var incidents []model.Incident
	err = db.Preload(clause.Associations).
		Where("creator_id IN ?", userIDs).
		Order("created_at DESC").
		Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// EscalateIncidentToAdmin escalates an incident to admin level
// EscalateIncidentToAdmin forces an incident to critical severity and alerts
// Admin/Gideon. Mirrors EscalateIncidentToQRF's authorization: the reporter
// can't escalate their own report, and only Admin/Gideon or the reporter's
// own Unit Head may do it — this endpoint previously had no check at all,
// letting any authenticated user (including the reporter) escalate anything.
func EscalateIncidentToAdmin(incidentID uint, escalatedBy userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}

	if escalatedBy.ID == incident.CreatorId {
		return model.Incident{}, fmt.Errorf("you cannot escalate your own report — your unit head must escalate it")
	}
	// Admin bypasses unconditionally; Gideon is scoped to incidents on an
	// operation they command (Gideon previously got the same unconditional
	// bypass as Admin, letting any Gideon escalate any incident anywhere);
	// everyone else falls back to the shared Unit-Head/Team-Lead scope rule
	// used everywhere else in the app.
	switch {
	case userUsecase.CallerHasRole(escalatedBy, userModel.ROLE_ADMIN):
	case userUsecase.CallerHasRole(escalatedBy, userModel.ROLE_GIDEON):
		inScope, scopeErr := isIncidentInGideonScope(incident, escalatedBy)
		if scopeErr != nil {
			return model.Incident{}, scopeErr
		}
		if !inScope {
			return model.Incident{}, fmt.Errorf("you can only escalate incidents on an operation you command")
		}
	default:
		if err := userUsecase.AuthorizeActingOnUser(escalatedBy, incident.CreatorId); err != nil {
			return model.Incident{}, err
		}
	}

	incident.Severity = "critical"
	incident.Notes = incident.Notes + "\n[ESCALATED TO ADMIN] " + time.Now().Format("2006-01-02 15:04:05")
	incident.AssignedBy = escalatedBy.ID

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}

	// Notify Gideon/Admin via Broadcast — scoped to just those two roles,
	// not system-wide (UnitId=0 with no Targets would otherwise reach everyone).
	go func() {
		adminRole := string(userModel.ROLE_ADMIN)
		gideonRole := string(userModel.ROLE_GIDEON)
		broadcast := broadcastModel.Broadcast{
			Title:   "URGENT: Incident Escalated",
			Message: fmt.Sprintf("Incident %s has been escalated to Admin level by %s %s. Severity: CRITICAL.", incident.IncidentCode, escalatedBy.Firstname, escalatedBy.Lastname),
			Type:    "text",
			Targets: []broadcastModel.BroadcastTarget{
				{RoleName: &adminRole},
				{RoleName: &gideonRole},
			},
		}

		if _, err := broadcastUsecase.BroadCastMessage(broadcast, escalatedBy); err != nil {
			log.Printf("Incident %s: escalate-to-admin broadcast failed: %v", incident.IncidentCode, err)
		}
	}()

	return incident, nil
}

// qrfEscalatableReportTypes are the unit report types Quick Response can be
// escalated into — deliberately excludes gideon/unit_head/me (not "units" in
// the operational sense) and qrf itself (already QRF's own reports).
var qrfEscalatableReportTypes = []string{
	model.ReportTypeAccessControl, model.ReportTypeSurveillance,
	model.ReportTypeCrowdControl, model.ReportTypeTraffic,
}

// EscalateIncidentToQRF puts an incident into the shared QRF queue — visible
// to every Quick Response member until one of them accepts it, at which point
// AcceptIncident claims it for that specific responder. Only the reporter's
// own Unit Head (or Admin/Gideon) can escalate it — never the reporter.
func EscalateIncidentToQRF(incidentID uint, escalatedBy userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}
	if incident.Status == "Closed" {
		return model.Incident{}, fmt.Errorf("incident is already closed")
	}

	isValidReportType := false
	for _, rt := range qrfEscalatableReportTypes {
		if incident.ReportType == rt {
			isValidReportType = true
			break
		}
	}
	if !isValidReportType {
		return model.Incident{}, fmt.Errorf("only access control, surveillance, crowd control, and traffic reports can be escalated to QRF")
	}

	if escalatedBy.ID == incident.CreatorId {
		return model.Incident{}, fmt.Errorf("you cannot escalate your own report — your unit head must escalate it")
	}
	// Admin bypasses unconditionally; Gideon is scoped to incidents on an
	// operation they command (previously an unconditional bypass identical
	// to Admin's); everyone else falls back to either the reporter's
	// permanent Unit Head, or this operation's team lead for whatever role
	// the reporter is serving under on this operation — the two are
	// independent (see IsRosterLeadOfReporter).
	switch {
	case userUsecase.CallerHasRole(escalatedBy, userModel.ROLE_ADMIN):
	case userUsecase.CallerHasRole(escalatedBy, userModel.ROLE_GIDEON):
		inScope, scopeErr := isIncidentInGideonScope(incident, escalatedBy)
		if scopeErr != nil {
			return model.Incident{}, scopeErr
		}
		if !inScope {
			return model.Incident{}, fmt.Errorf("you can only escalate incidents on an operation you command")
		}
	default:
		if err := userUsecase.AuthorizeActingOnUser(escalatedBy, incident.CreatorId); err != nil {
			allowed := false
			if incident.OperationId != nil {
				isOperationLead, leadErr := specialRolesUsecase.IsRosterLeadOfReporter(*incident.OperationId, escalatedBy.ID, incident.CreatorId)
				if leadErr != nil {
					return model.Incident{}, leadErr
				}
				allowed = isOperationLead
			}
			if !allowed {
				return model.Incident{}, err
			}
		}
	}
	// Atomic conditional UPDATE (WHERE escalated_to_qrf = 0) instead of the
	// read-then-write this used to do — two concurrent escalate calls from
	// different, both-authorized unit heads could otherwise both pass the
	// EscalatedToQRF check above and both write, producing a duplicate
	// [ESCALATED TO QRF] note and a duplicate QRF-wide broadcast. Same
	// pattern AcceptIncident already uses in this file for the equivalent
	// claim race.
	newNotes := incident.Notes + "\n[ESCALATED TO QRF] " + time.Now().Format("2006-01-02 15:04:05")
	result := db.Model(&model.Incident{}).
		Where("id = ? AND escalated_to_qrf = ?", incidentID, false).
		Updates(map[string]interface{}{
			"escalated_to_qrf": true,
			"notes":            newNotes,
		})
	if result.Error != nil {
		return model.Incident{}, exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident already escalated to QRF")
	}

	if err := db.First(&incident, incidentID).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}

	// Notify every Quick Response member — scoped to that role only, not
	// system-wide (same targeting mechanism used for Escalate-to-Admin).
	go func() {
		qrfRole := string(userModel.ROLE_QUICK_RESPONSE)
		broadcast := broadcastModel.Broadcast{
			Title:   "New QRF Escalation",
			Message: fmt.Sprintf("Incident %s (%s) has been escalated to Quick Response by %s %s.", incident.IncidentCode, incident.ReportType, escalatedBy.Firstname, escalatedBy.Lastname),
			Type:    "text",
			Targets: []broadcastModel.BroadcastTarget{
				{RoleName: &qrfRole},
			},
		}
		if _, err := broadcastUsecase.BroadCastMessage(broadcast, escalatedBy); err != nil {
			log.Printf("Incident %s: escalate-to-QRF broadcast failed: %v", incident.IncidentCode, err)
		}
	}()

	return incident, nil
}

// GetQRFEscalationQueue returns incidents escalated to QRF that no specific
// responder has claimed yet (assigned_to = 0) — the shared pool every Quick
// Response member sees until one of them accepts it.
// The report_type IN (...) filter this used to carry is gone: it matched
// the 4 categories EscalateIncidentToQRF itself validates a report against
// before setting escalated_to_qrf, but Gideon's ReassignIncidentToRole can
// now push ANY incident (including a plain "general" report) into the QRF
// queue directly, without going through that type check first — with the
// old filter still in place, such an incident would have escalated_to_qrf
// = true yet never actually show up in this queue. escalated_to_qrf itself
// is already the authoritative "belongs in this queue" signal.
func GetQRFEscalationQueue() ([]model.Incident, error) {
	db := database.GetDB()
	var incidents []model.Incident
	err := db.Preload(clause.Associations).
		Where("escalated_to_qrf = ? AND assigned_to = 0 AND status != ?", true, "Closed").
		Order("created_at DESC").
		Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// GetEscalatedIncidents returns incidents that have been escalated (severity
// = critical). Admin sees every critical incident system-wide; a Gideon sees
// only critical incidents on an operation they command — this endpoint
// previously had no authorization or scoping at all (any authenticated user
// of any role could see every critical incident in the system).
func GetEscalatedIncidents(actor userModel.Users) ([]model.Incident, error) {
	db := database.GetDB().Preload(clause.Associations).Where("severity = ?", "critical")

	if userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) && !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		opIds, err := gideonOperationIds(actor)
		if err != nil {
			return nil, err
		}
		if len(opIds) == 0 {
			return []model.Incident{}, nil
		}
		db = db.Where("operation_id IN ?", opIds)
	}

	var incidents []model.Incident
	if err := db.Order("created_at DESC").Find(&incidents).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// ReassignIncidentToUnit reassigns an incident to a different unit. Had no
// authorization check at all — any authenticated user could hand any
// incident to any unit — so this now uses the same Admin-unconditional,
// Gideon-scoped-to-their-operation, else-reporter's-unit-head rule as
// escalation.
// reassignableRoleFunctions maps a reassignment target (the category an
// incident gets queued under) to the actual account role whose holders may
// claim it out of that queue. The two don't always share the same spelling:
// Quick Response's account role is "quick_response" but its queue category
// is "qrf", and Traffic Unit's account role is "traffic_unit" versus its
// category "traffic".
var reassignableRoleFunctions = map[string]userModel.Role{
	model.ReportTypeQRF:           userModel.ROLE_QUICK_RESPONSE,
	model.ReportTypeAccessControl: userModel.ROLE_ACCESS_CONTROL,
	model.ReportTypeCrowdControl:  userModel.ROLE_CROWD_CONTROL,
	model.ReportTypeSurveillance:  userModel.ROLE_SURVEILLANCE,
	model.ReportTypeTraffic:       userModel.ROLE_TRAFFIC_UNIT,
}

// actorRoleCategories returns the queue category (see
// reassignableRoleFunctions) for every non-QRF field-response role actor
// holds — used by AcceptIncident to let e.g. an access_control officer claim
// an incident reassigned into their own role's queue.
func actorRoleCategories(actor userModel.Users) []string {
	roleToCategory := map[userModel.Role]string{
		userModel.ROLE_ACCESS_CONTROL: model.ReportTypeAccessControl,
		userModel.ROLE_SURVEILLANCE:   model.ReportTypeSurveillance,
		userModel.ROLE_CROWD_CONTROL:  model.ReportTypeCrowdControl,
		userModel.ROLE_TRAFFIC_UNIT:   model.ReportTypeTraffic,
	}
	var categories []string
	for _, ur := range actor.Roles {
		if ur.Role == nil {
			continue
		}
		if cat, ok := roleToCategory[ur.Role.Name]; ok {
			categories = append(categories, cat)
		}
	}
	return categories
}

// ReassignIncidentToRole puts an incident into the shared queue for a
// specific operational function — qrf, access_control, crowd_control,
// surveillance, or traffic — unassigned, visible to every holder of that
// role until one of them claims it via AcceptIncident. This replaces the
// old unit-based reassignment: Gideon hands an incident off to a function
// that should be working it, not a permanent organizational Unit (Admin no
// longer creates Units for this purpose at all).
func ReassignIncidentToRole(incidentID uint, role string, reassignedBy userModel.Users) (model.Incident, error) {
	if _, ok := reassignableRoleFunctions[role]; !ok {
		return model.Incident{}, fmt.Errorf("invalid role: must be one of qrf, access_control, crowd_control, surveillance, traffic")
	}

	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}
	if incident.Status == "Closed" {
		return model.Incident{}, fmt.Errorf("incident is already closed")
	}

	// Mirrors the escalation functions' self-serve guard: a reporter's own
	// unit head/team lead must reassign it, not the reporter themselves.
	if reassignedBy.ID == incident.CreatorId {
		return model.Incident{}, fmt.Errorf("you cannot reassign your own report — your unit head must reassign it")
	}
	switch {
	case userUsecase.CallerHasRole(reassignedBy, userModel.ROLE_ADMIN):
	case userUsecase.CallerHasRole(reassignedBy, userModel.ROLE_GIDEON):
		inScope, scopeErr := isIncidentInGideonScope(incident, reassignedBy)
		if scopeErr != nil {
			return model.Incident{}, scopeErr
		}
		if !inScope {
			return model.Incident{}, fmt.Errorf("you can only reassign incidents on an operation you command")
		}
	default:
		if err := userUsecase.AuthorizeActingOnUser(reassignedBy, incident.CreatorId); err != nil {
			return model.Incident{}, err
		}
	}

	newNotes := incident.Notes + "\n[REASSIGNED TO " + strings.ToUpper(role) + "] " + time.Now().Format("2006-01-02 15:04:05")
	updates := map[string]interface{}{
		"assigned_to": 0,
		"assigned_by": reassignedBy.ID,
		"notes":       newNotes,
	}
	if role == model.ReportTypeQRF {
		updates["escalated_to_qrf"] = true
		updates["escalated_role"] = nil
	} else {
		updates["escalated_role"] = role
	}
	if err := db.Model(&model.Incident{}).Where("id = ?", incidentID).Updates(updates).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}
	if err := db.First(&incident, incidentID).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}

	// Notify every holder of that role — scoped by role name, not
	// system-wide, same targeting mechanism used for escalate-to-QRF.
	go func() {
		roleName := string(reassignableRoleFunctions[role])
		broadcast := broadcastModel.Broadcast{
			Title:   "Incident Reassigned",
			Message: fmt.Sprintf("Incident %s has been reassigned to %s by %s %s.", incident.IncidentCode, role, reassignedBy.Firstname, reassignedBy.Lastname),
			Type:    "text",
			Targets: []broadcastModel.BroadcastTarget{{RoleName: &roleName}},
		}
		if _, err := broadcastUsecase.BroadCastMessage(broadcast, reassignedBy); err != nil {
			log.Printf("Incident %s: reassign-to-role broadcast failed: %v", incident.IncidentCode, err)
		}
	}()

	return incident, nil
}

// GetRoleEscalationQueue returns the shared, unclaimed queue for one of the
// 4 non-QRF field-response roles (access_control, surveillance,
// crowd_control, traffic) — mirrors GetQRFEscalationQueue's shape.
func GetRoleEscalationQueue(role string) ([]model.Incident, error) {
	if role == model.ReportTypeQRF {
		return GetQRFEscalationQueue()
	}
	if _, ok := reassignableRoleFunctions[role]; !ok {
		return nil, fmt.Errorf("invalid role: must be one of qrf, access_control, crowd_control, surveillance, traffic")
	}
	db := database.GetDB()
	var incidents []model.Incident
	err := db.Preload(clause.Associations).
		Where("escalated_role = ? AND assigned_to = 0 AND status != ?", role, "Closed").
		Order("created_at DESC").
		Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// GetIncidentsByOperation returns every report submitted during an operation,
// optionally filtered by the reporting user's unit (joined via user_units/units)
// and by report type, sorted chronologically (ascending or descending).
func GetIncidentsByOperation(operationId uint, unitFilter, typeFilter, sortBy string) ([]model.Incident, error) {
	db := database.GetDB().Preload(clause.Associations).Model(&model.Incident{}).
		Where("operation_id = ?", operationId)

	if unitFilter != "" {
		db = db.Where("creator_id IN (?)",
			database.GetDB().Table("user_units").
				Select("user_id").
				Joins("JOIN units ON units.id = user_units.unit_id").
				Where("units.name = ?", unitFilter),
		)
	}
	if typeFilter != "" {
		db = db.Where("type = ?", typeFilter)
	}

	order := "created_at DESC"
	if sortBy == "asc" {
		order = "created_at ASC"
	}

	var incidents []model.Incident
	if err := db.Order(order).Find(&incidents).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}
