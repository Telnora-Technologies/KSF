package usecase

import (
	"errors"
	"fmt"
	"log"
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
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"github.com/ksf-service/utils/safego"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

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

// uniqueIds returns ids with duplicates removed, preserving first-seen order.
func uniqueIds(ids ...[]uint) []uint {
	seen := map[uint]bool{}
	var out []uint
	for _, list := range ids {
		for _, id := range list {
			if !seen[id] {
				seen[id] = true
				out = append(out, id)
			}
		}
	}
	return out
}

// decideReportOperation applies the strict rule: NO OPERATION, NO REPORT. A
// report is filed only against exactly one operation, deduced from the
// reporter's candidate operations (roster / command / Admin-M&E: all active):
//   - exactly one candidate: that operation, automatically;
//   - several: the reporter must say which — never guessed, never skipped;
//   - none: the report is refused (and the message says whether that is
//     because no operation is active at all, or because they are not on one).
func decideReportOperation(candidateOpIds []uint, anyActiveOperation bool) (uint, error) {
	switch {
	case len(candidateOpIds) == 1:
		return candidateOpIds[0], nil
	case len(candidateOpIds) >= 2:
		return 0, fmt.Errorf("you are on more than one active operation — choose which operation this report is for")
	case !anyActiveOperation:
		return 0, fmt.Errorf("there is no active operation right now — an admin must create one before reports can be filed")
	default:
		return 0, fmt.Errorf("you are not on an active operation — ask an admin to add you to one before filing a report")
	}
}

// reportCandidateOperationIds returns the ACTIVE operations a person's report
// could belong to: the ones they are rostered on, plus (for a Gideon) the ones
// they command, plus (for Admin and M&E, who work across operations) every
// active operation. Units no longer exist — the roster is the link.
func reportCandidateOperationIds(user userModel.Users) ([]uint, error) {
	rosterIds, err := fieldRosterActiveOperationIds(user.ID)
	if err != nil {
		return nil, err
	}
	var commandedIds []uint
	if userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) {
		commandedIds, err = gideonOperationIds(user)
		if err != nil {
			return nil, err
		}
	}
	var allActiveIds []uint
	if userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(user, userModel.ROLE_MONITORING) {
		if err := database.GetDB().Model(&operationsModel.Operations{}).
			Where("status = ?", operationsModel.OperationStatusActive).
			Pluck("id", &allActiveIds).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
	}
	return uniqueIds(rosterIds, commandedIds, allActiveIds), nil
}

// reportOperationAllowed decides whether user may file a report against op:
// it must be active, and the reporter must be Admin/M&E (cross-operation), its
// commander, or rostered on it. Previously a client-supplied operation_id was
// accepted without any check, so anyone could file into any operation.
func reportOperationAllowed(op operationsModel.Operations, user userModel.Users, candidateOpIds []uint) error {
	if op.Status != operationsModel.OperationStatusActive {
		return fmt.Errorf("that operation is not active")
	}
	if userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(user, userModel.ROLE_MONITORING) {
		return nil
	}
	for _, id := range candidateOpIds {
		if id == op.ID {
			return nil
		}
	}
	return fmt.Errorf("you are not rostered to that operation")
}

// validateReportOperation loads the operation a client named and applies
// reportOperationAllowed.
func validateReportOperation(operationId uint, user userModel.Users) error {
	var op operationsModel.Operations
	if err := database.GetDB().First(&op, operationId).Error; err != nil {
		return fmt.Errorf("operation not found")
	}
	candidateOpIds, err := reportCandidateOperationIds(user)
	if err != nil {
		return err
	}
	return reportOperationAllowed(op, user, candidateOpIds)
}

// MyOperation is one operation a person can file a report against.
type MyOperation struct {
	ID        uint   `json:"id"`
	Name      string `json:"name"`
	Venue     string `json:"venue"`
	EventDate string `json:"event_date"`
}

// GetMyActiveOperations lists the active operations the caller can file a
// report against (rostered on, or commanded). The app asks the reporter which
// one when there is more than one.
func GetMyActiveOperations(user userModel.Users) ([]MyOperation, error) {
	ids, err := reportCandidateOperationIds(user)
	if err != nil {
		return nil, err
	}
	out := []MyOperation{}
	if len(ids) == 0 {
		return out, nil
	}
	if err := database.GetDB().Table("operations").
		Select("id, name, venue, event_date").
		Where("id IN ? AND status = ?", ids, operationsModel.OperationStatusActive).
		Order("created_at DESC").
		Scan(&out).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return out, nil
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

// IsIncidentInGideonScope is the exported form of isIncidentInGideonScope for
// sibling modules (e.g. crowd control) that authorize a Gideon per operation.
func IsIncidentInGideonScope(incident model.Incident, actor userModel.Users) (bool, error) {
	return isIncidentInGideonScope(incident, actor)
}

// isScopedGideon reports whether actor's incident access must be limited to
// the operations they command: a Gideon who is not also Admin or a holder of
// a field-response role (those keep their own, broader-by-design scope).
//
// C2c: a permanent Unit Head used to widen a Gideon's scope here too -
// removed along with the rest of the retired units system, with no Team
// Lead replacement (a Team Lead's own scope is already operation-bound, so
// there's nothing broader to grant a Gideon who also happens to lead a team).
func isScopedGideon(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) &&
		!userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) &&
		len(actorRoleCategories(actor)) == 0
}

// scopedGideonOperationIds returns the operations a scoped Gideon may see
// incidents for. scoped=false means actor is not a scoped Gideon and no
// narrowing applies; scoped=true with no ids means they command nothing
// active, so nothing is visible.
func scopedGideonOperationIds(actor userModel.Users) (opIds []uint, scoped bool, err error) {
	if !isScopedGideon(actor) {
		return nil, false, nil
	}
	opIds, err = gideonOperationIds(actor)
	return opIds, true, err
}

// activeCommanderIds returns the Gideons commanding the given ACTIVE operations.
func activeCommanderIds(operationIds []uint) []uint {
	if len(operationIds) == 0 {
		return nil
	}
	var ids []uint
	database.GetDB().Model(&operationsModel.Operations{}).
		Where("id IN ? AND status = ? AND gideon_id <> 0", operationIds, operationsModel.OperationStatusActive).
		Pluck("gideon_id", &ids)
	return ids
}

// reporterTeamLeadIds returns the team lead(s) of the role group(s) the
// reporter belongs to on the given operation (special_role_assignments rows
// sharing the reporter's operation and role, flagged is_lead). "lead" is a
// reserved word in MySQL 8, hence the short aliases.
func reporterTeamLeadIds(reporterId, operationId uint) []uint {
	var ids []uint
	database.GetDB().
		Table("special_role_assignments AS ld").
		Joins("JOIN special_role_assignments AS mb ON mb.operation_id = ld.operation_id AND mb.role = ld.role").
		Where("mb.user_id = ? AND ld.operation_id = ? AND ld.is_lead = ?", reporterId, operationId, true).
		Distinct().
		Pluck("ld.user_id", &ids)
	return ids
}

// adminUserIds returns every user holding the Admin role.
func adminUserIds() []uint {
	var ids []uint
	database.GetDB().Model(&userModel.UserRoles{}).
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name = ?", userModel.ROLE_ADMIN).
		Pluck("user_roles.user_id", &ids)
	return ids
}

// newReportRecipients decides who is alerted about a new report. Units and
// unit heads no longer exist; the operation roster is the link:
//   - report linked to an operation: that operation's Gideon (commander) and
//     the team lead of the reporter's role group on it;
//   - report NOT linked (no operation, or the reporter is on several and did
//     not say which): every Admin, plus the commanders of the operations it
//     could belong to — so it can never reach nobody.
//
// The reporter is never alerted about their own report.
func newReportRecipients(incident model.Incident, creator userModel.Users) []uint {
	var ids []uint
	if incident.OperationId != nil {
		ids = uniqueIds(
			activeCommanderIds([]uint{*incident.OperationId}),
			reporterTeamLeadIds(creator.ID, *incident.OperationId),
		)
	} else {
		candidates, _ := reportCandidateOperationIds(creator)
		ids = uniqueIds(adminUserIds(), activeCommanderIds(candidates))
	}
	out := make([]uint, 0, len(ids))
	for _, id := range ids {
		if id != 0 && id != creator.ID {
			out = append(out, id)
		}
	}
	return out
}

// notifyNewReport alerts the people newReportRecipients selects.
func notifyNewReport(incident model.Incident, creator userModel.Users) {
	title := "New report submitted"
	body := fmt.Sprintf("%s %s submitted a new %s report", creator.Firstname, creator.Lastname, incident.Type)
	if incident.OperationId == nil {
		title = "New report needs an operation"
		body = fmt.Sprintf("%s %s filed a %s report that is not linked to an operation", creator.Firstname, creator.Lastname, incident.Type)
	}

	incidentId := uint(incident.ID)
	told := map[uint]bool{}
	for _, id := range newReportRecipients(incident, creator) {
		told[id] = true
		notificationsUsecase.CreateNotification(id, notificationsModel.NotifNewReport,
			title, body, "incident", &incidentId)
	}
	notifyAdminsOfCriticalReport(incident, creator, told)
}

// activeUserIds filters ids down to accounts that can use the app.
func activeUserIds(ids []uint) []uint {
	if len(ids) == 0 {
		return ids
	}
	var active []uint
	database.GetDB().Model(&userModel.Users{}).Scopes(userModel.ActiveAccounts).
		Where("users.id IN ?", ids).Pluck("users.id", &active)
	return active
}

// incidentStatusRecipients returns who should be told about a change to an
// EXISTING incident's status (accepted, en route, on scene, closed): the
// reporter, their team lead, and the operation's Gideon — the same people
// newReportRecipients tells about a brand new report, plus the reporter
// themselves this time, since it's their own report's progress. Falls back to
// every Admin if the incident somehow has no operation. Never includes the
// person who just performed the action, and never a suspended account.
func incidentStatusRecipients(incident model.Incident, actorId uint) []uint {
	ids := []uint{incident.CreatorId}
	if incident.OperationId != nil {
		ids = append(ids, activeCommanderIds([]uint{*incident.OperationId})...)
		ids = append(ids, reporterTeamLeadIds(incident.CreatorId, *incident.OperationId)...)
	} else {
		ids = append(ids, adminUserIds()...)
	}
	unique := uniqueIds(ids)
	out := make([]uint, 0, len(unique))
	for _, id := range unique {
		if id != 0 && id != actorId {
			out = append(out, id)
		}
	}
	return activeUserIds(out)
}

// notifyIncidentStatus tells incidentStatusRecipients about one step in an
// incident's life — accepted, en route, on scene, or closed — none of which
// told anyone before this.
func notifyIncidentStatus(incident model.Incident, actor userModel.Users, verb string) {
	incidentId := uint(incident.ID)
	title := fmt.Sprintf("Report %s", verb)
	body := fmt.Sprintf("%s %s marked your %s report as %s", actor.Firstname, actor.Lastname, incident.Type, strings.ToLower(verb))
	for _, id := range incidentStatusRecipients(incident, actor.ID) {
		notificationsUsecase.CreateNotification(id, notificationsModel.NotifOperationalUpdate, title, body, "incident", &incidentId)
	}
}

// activeAdminUserIds returns the Admins whose accounts can use the app.
func activeAdminUserIds() []uint {
	ids := adminUserIds()
	if len(ids) == 0 {
		return nil
	}
	var active []uint
	database.GetDB().Model(&userModel.Users{}).Scopes(userModel.ActiveAccounts).
		Where("users.id IN ?", ids).Pluck("users.id", &active)
	return active
}

// notifyAdminsOfCriticalReport rings every Admin's bell for a CRITICAL report on
// any operation. Ordinary reports do not: they go to the operation's Gideon and
// the reporter's team lead, and an Admin who rang for every report would soon
// stop noticing. Nobody is told twice (alreadyTold) and the reporter is never
// told about their own report.
func notifyAdminsOfCriticalReport(incident model.Incident, creator userModel.Users, alreadyTold map[uint]bool) {
	if incident.Severity != "critical" {
		return
	}
	where := ""
	if incident.OperationId != nil {
		var op operationsModel.Operations
		if err := database.GetDB().Select("id", "name").First(&op, *incident.OperationId).Error; err == nil {
			where = " on " + op.Name
		}
	}
	body := fmt.Sprintf("%s %s filed a CRITICAL %s report%s", creator.Firstname, creator.Lastname, incident.Type, where)
	incidentId := uint(incident.ID)
	for _, id := range activeAdminUserIds() {
		if id == creator.ID || alreadyTold[id] {
			continue
		}
		// CreateNotification pushes to the phone itself now - no separate
		// SendExpoPush call needed here.
		notificationsUsecase.CreateNotification(id, notificationsModel.NotifNewReport,
			"CRITICAL report", body, "incident", &incidentId)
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

// NewReportFromRequest builds the record for a NEW report from only the fields a
// reporter is allowed to choose. The request body is decoded straight into the
// database model, so without this a caller could send an existing report's `id`
// and overwrite that report, or file a report that is already Closed, already
// escalated, or credited to someone else. Everything not copied here (id, code,
// creator, status, queue status, response times, review fields, assignment) is
// set by the server. The location record gets a fresh id too.
func NewReportFromRequest(in model.Incident) model.Incident {
	out := model.Incident{
		Title:          in.Title,
		ReportType:     in.ReportType,
		Type:           in.Type,
		Description:    in.Description,
		Severity:       in.Severity,
		MediaURLs:      in.MediaURLs,
		Notes:          in.Notes,
		SuspectName:    in.SuspectName,
		VehiclePlate:   in.VehiclePlate,
		SuspectID:      in.SuspectID,
		OtherSuspectID: in.OtherSuspectID,
		SuspectType:    in.SuspectType,
		OperationId:    in.OperationId,
	}
	if in.IncidentLocation != nil {
		out.IncidentLocation = &model.IncidentLocation{
			Longitude: in.IncidentLocation.Longitude,
			Latitude:  in.IncidentLocation.Latitude,
			Address:   in.IncidentLocation.Address,
			Region:    in.IncidentLocation.Region,
		}
	}
	return out
}

// IncidentUseCase handles business logic
func ReportIncident(incident model.Incident, user userModel.Users) (model.Incident, error) {
	// A report is always a NEW row: a non-zero id would make Save overwrite an
	// existing one. (The HTTP handler already builds a clean record; this is the
	// backstop for every other caller.)
	incident.ID = 0
	if incident.IncidentLocation != nil {
		incident.IncidentLocation.ID = 0
	}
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

	// STRICT: no operation, no report. If the client named an operation the
	// reporter must actually belong to it; otherwise the operation is deduced
	// from the roster (exactly one), the reporter must choose (several), or the
	// report is refused (none). Field-roster roles, Admin/M&E and Gideon all
	// follow this rule; they differ only in which operations are candidates.
	if incident.OperationId != nil {
		if err := validateReportOperation(*incident.OperationId, user); err != nil {
			return model.Incident{}, err
		}
	} else {
		candidateOpIds, cErr := reportCandidateOperationIds(user)
		if cErr != nil {
			return model.Incident{}, cErr
		}
		anyActive := len(candidateOpIds) > 0
		if !anyActive {
			var activeCount int64
			if err := db.Model(&operationsModel.Operations{}).
				Where("status = ?", operationsModel.OperationStatusActive).
				Count(&activeCount).Error; err != nil {
				return model.Incident{}, exception.HandleDBError(err)
			}
			anyActive = activeCount > 0
		}
		opId, dErr := decideReportOperation(candidateOpIds, anyActive)
		if dErr != nil {
			return model.Incident{}, dErr
		}
		incident.OperationId = &opId
	}

	// G2: AssignedTo is a USER id everywhere else this incident is read
	// (AcceptIncident, CloseIncident's authorization, the notification right
	// below) - this used to validate it against UserRoles.ID instead (a
	// different table's own row id), so a real, valid user id could be
	// wrongly refused if it didn't also happen to match a role-assignment
	// row, or in principle let through a bogus id that happened to collide
	// with one.
	if incident.AssignedTo != 0 {
		assignee := userModel.Users{ID: incident.AssignedTo}
		err := db.Find(&assignee)
		if err.Error != nil {
			return model.Incident{}, exception.HandleDBError(err.Error)
		}
		if err.RowsAffected == 0 {
			return model.Incident{}, fmt.Errorf("invalid assignment: no such user")
		}
	}

	// A7c: media riding along in the report body used to upload in a
	// background goroutine, only ever logged on failure - the reporter
	// always got back "report submitted" even when the attached photo/video
	// never made it to S3, leaving a report with no media and nobody ever
	// told. Uploading here, before the save, means a failure is a real error
	// the reporter sees immediately instead of a silent gap.
	if incident.MediaURLs != "" {
		data, contentType, err := misc.ParseBase64Image(incident.MediaURLs)
		if err != nil {
			return model.Incident{}, fmt.Errorf("could not read the attached media: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "incident_media/",
		})
		if err != nil {
			return model.Incident{}, fmt.Errorf("media could not be attached: %w", err)
		}
		incident.MediaURLs = link
	}

	if err := db.Save(&incident).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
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
		// Archived incidents (E5) are excluded from this default view - they
		// still exist, in full, just not in the everyday list. See
		// ArchiveOldIncidents/GetArchivedIncidents.
		q := db.Preload(clause.Associations).Where("archived = ?", false)
		// An M&E-only account gets no transport data anywhere (owner decision): transport reports stay out of its lists.
		if user.IsMonitoringOnly() {
			q = withoutTransportReports(q)
		}
		if err := q.Order("created_at DESC").Find(&incidents).Error; err != nil {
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
		// A Gideon's own reports are always theirs to see, whether or not the
		// report was linked to an operation or assigned to them.
		if len(opIds) > 0 {
			q = q.Where("creator_id = ? OR assigned_to = ? OR operation_id IN ?", user.ID, user.ID, opIds)
		} else {
			q = q.Where("creator_id = ? OR assigned_to = ?", user.ID, user.ID)
		}
		// Newest first, so every "recent" list built from this is really the recent ones.
		if err := q.Order("created_at DESC").Find(&incidents).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		return incidents, nil
	}

	// Everyone else (field roles, team leads, and people with no role at all)
	// sees only: reports they filed, reports assigned to them, and unclaimed
	// reports on an operation they are CURRENTLY rostered on. This used to be
	// "assigned to me OR unassigned", i.e. every unclaimed report of every
	// operation in the system, open to any signed-in account.
	opIds, err := fieldRosterActiveOperationIds(user.ID)
	if err != nil {
		return nil, err
	}
	leadOpIds, err := leadActiveOperationIds(user.ID)
	if err != nil {
		return nil, err
	}
	where, args := ordinaryVisibleIncidentClause(user.ID, opIds, leadOpIds)
	err = db.Preload(clause.Associations).Where(where, args...).Order("created_at DESC").Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	// The reporter's phone, email, photo, rank and last location are not for
	// colleagues: they see who filed it (name), nothing more.
	redactIncidentPeople(incidents, user.ID)
	return incidents, nil
}

// withoutTransportReports leaves transport reports (report_type "transport") out of a query. Used for M&E-only
// accounts, which get no transport data anywhere. A report with no type at all is kept.
func withoutTransportReports(q *gorm.DB) *gorm.DB {
	return q.Where("(report_type IS NULL OR report_type <> ?)", model.ReportTypeTransport)
}

// HideFromMonitoringOnly says whether an incident must be hidden from this person: a transport report and an
// M&E-only account.
func HideFromMonitoringOnly(incident model.Incident, actor userModel.Users) bool {
	return incident.ReportType == model.ReportTypeTransport && actor.IsMonitoringOnly()
}

// ArchiveOldIncidents (E5) marks incidents as archived - never deleted, see
// Incident.Archived - once the operation they belong to ended (any
// non-active status) more than afterDays ago; an incident with no operation
// link at all is archived once the incident itself is that old. Keeps
// Admin/M&E's default incidents view (GetIncidents) from growing with the
// organisation's entire history. Returns how many were newly archived.
func ArchiveOldIncidents(afterDays int) (int64, error) {
	if afterDays <= 0 {
		return 0, fmt.Errorf("afterDays must be positive")
	}
	db := database.GetDB()
	dateCutoff := time.Now().AddDate(0, 0, -afterDays).Format("2006-01-02")
	timeCutoff := time.Now().AddDate(0, 0, -afterDays)

	result := db.Model(&model.Incident{}).
		Where("archived = ?", false).
		Where(
			"(operation_id IS NOT NULL AND operation_id IN (SELECT id FROM operations WHERE status <> ? AND event_date < ?)) OR (operation_id IS NULL AND created_at < ?)",
			operationsModel.OperationStatusActive, dateCutoff, timeCutoff,
		).
		Update("archived", true)
	if result.Error != nil {
		return 0, exception.HandleDBError(result.Error)
	}
	return result.RowsAffected, nil
}

// leadActiveOperationIds returns the ids of every running operation userId is a team lead on
// (any team). A team lead is allowed to see their operation's Crowd Control reports.
func leadActiveOperationIds(userId uint) ([]uint, error) {
	var ids []uint
	if err := database.GetDB().
		Table("special_role_assignments").
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id").
		Where("special_role_assignments.user_id = ? AND special_role_assignments.is_lead = ? AND operations.status = ?", userId, true, operationsModel.OperationStatusActive).
		Distinct().
		Pluck("special_role_assignments.operation_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// ordinaryVisibleIncidentClause builds the WHERE clause for the reports an
// ordinary person (not Admin, M&E or Gideon) may list:
//   - reports they filed or that are assigned to them - but only while the operation the
//     report belongs to is still running (a finished operation's reports drop out of the
//     everyday list; Admin and M&E keep the full history);
//   - unclaimed reports on an operation they are currently on, EXCEPT Crowd Control reports,
//     which only the team lead of that operation sees (an ordinary member sees their own).
//
// Reports with no operation recorded (very old data) stay visible to their own filer.
func ordinaryVisibleIncidentClause(userID uint, activeOpIds, leadOpIds []uint) (string, []interface{}) {
	own := "(creator_id = ? OR assigned_to = ?) AND (operation_id IS NULL OR operation_id IN (SELECT id FROM operations WHERE status = ?))"
	ownArgs := []interface{}{userID, userID, operationsModel.OperationStatusActive}
	if len(activeOpIds) == 0 {
		return own, ownArgs
	}
	return "(" + own + ") OR (assigned_to = 0 AND operation_id IN ? AND (report_type <> ? OR operation_id IN ?))",
		append(ownArgs, activeOpIds, model.ReportTypeCrowdControl, leadOpIds)
}

// redactedPerson keeps only who a person is: their id and name.
func redactedPerson(u *userModel.Users) *userModel.Users {
	if u == nil {
		return nil
	}
	return &userModel.Users{ID: u.ID, Firstname: u.Firstname, Lastname: u.Lastname}
}

// redactIncidentPeople shrinks the reporter and reviewer records on reports the
// viewer did not file themselves down to id and name (contact details, email,
// photo, rank, username and location stay with Admin, M&E and the Gideon).
func redactIncidentPeople(incidents []model.Incident, viewerID uint) {
	for i := range incidents {
		if incidents[i].CreatorId != viewerID {
			incidents[i].Creator = redactedPerson(incidents[i].Creator)
		}
		if incidents[i].ReviewedBy != nil && incidents[i].ReviewedBy.ID != viewerID {
			incidents[i].ReviewedBy = redactedPerson(incidents[i].ReviewedBy)
		}
	}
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
// GetIncidentByID is the single-incident lookup B13b's notification
// deep-linking needs — the caller only knows the incident id (from the
// notification payload), not which operation it belongs to, and the
// existing lookups (by operation, by creator, by team lead) all require
// knowing that first. Same access tier as GetAllIncidentsForExport
// (Admin/M&E, org-wide, no extra per-operation check), since both already
// see every incident regardless of which operation it's on.
func GetIncidentByID(incidentId uint) (model.Incident, error) {
	var incident model.Incident
	if err := database.GetDB().Preload(clause.Associations).First(&incident, incidentId).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}
	return incident, nil
}

// GetIncidentByIDFor is GetIncidentByID for a known caller: a transport report is "not found" for an M&E-only account.
func GetIncidentByIDFor(incidentId uint, actor userModel.Users) (model.Incident, error) {
	incident, err := GetIncidentByID(incidentId)
	if err != nil {
		return incident, err
	}
	if HideFromMonitoringOnly(incident, actor) {
		return model.Incident{}, exception.HandleDBError(gorm.ErrRecordNotFound)
	}
	return incident, nil
}

func GetAllIncidentsForExport(actor userModel.Users, status, severity string, from, to *time.Time) ([]model.Incident, error) {
	db := database.GetDB().Model(&model.Incident{})
	if actor.IsMonitoringOnly() {
		db = withoutTransportReports(db)
	}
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
	q := db.Preload(clause.Associations).Where("creator_id = ?", userID)
	// A Gideon reading someone else's reports only sees those filed on an
	// operation they command, not that person's reports on other operations.
	if actor.ID != userID {
		opIds, scoped, sErr := scopedGideonOperationIds(actor)
		if sErr != nil {
			return nil, sErr
		}
		if scoped {
			if len(opIds) == 0 {
				return []model.Incident{}, nil
			}
			q = q.Where("operation_id IN ?", opIds)
		}
	}
	err := q.Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// authorizeCloseIncident enforces that an incident can only be closed by the
// reporter's own Unit Head, by Admin unconditionally, or by the QRF officer
// it is actually assigned to. Admin bypasses unconditionally, including on a
// report they filed themselves, since they're already the top of the
// escalation chain. Gideon deliberately does NOT get a bypass here — Gideon
// is a command/oversight role (escalate to Admin, reassign to a unit) and
// closing is left to whichever field role is actually working the incident;
// Gideon previously bypassed this unconditionally, identical to Admin,
// letting any Gideon close any incident anywhere in the system regardless of
// which operation it belonged to, then later only within their own operation
// (see isIncidentInGideonScope) — both were broader than intended. Quick
// Response does NOT get an unconditional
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
	// G2: the actual assigned responder may always close their own incident —
	// this used to be checked ONLY inside the Quick Response branch below
	// (and that branch returned immediately either way), so a field officer
	// who filed a report about something they then also handled themselves,
	// and was legitimately assigned to it, still hit the "cannot close your
	// own report" refusal further down purely because they were also its
	// creator — being the genuine assignee didn't matter outside of QRF.
	if incident.AssignedTo != 0 && incident.AssignedTo == actor.ID {
		return nil
	}
	if actor.ID == incident.CreatorId {
		return fmt.Errorf("you cannot close your own report — the team it was escalated to must close it")
	}
	// This operation's team lead for whatever role the reporter is actually
	// serving under on this operation. An incident with no linked operation
	// has no such lead.
	// G2: a Quick Response team lead used to never reach this far - holding
	// the quick_response role alone used to return an early refusal above
	// unless they were the exact assignee, so a QRF team lead could never
	// close a report assigned to one of their own members, unlike every
	// other role's team lead.
	//
	// C2c: the reporter's permanent Unit Head used to have an independent
	// branch here too (IsUserMemberOfUnitsHeadedBy) — removed now that Team
	// Lead is the real, permanent equivalent.
	if incident.OperationId != nil {
		isOperationLead, err := specialRolesUsecase.IsRosterLeadOfReporter(*incident.OperationId, actor.ID, incident.CreatorId)
		if err != nil {
			return err
		}
		if isOperationLead {
			return nil
		}
	}
	return fmt.Errorf("only the reporter's team lead for this operation, admin, or the assigned quick response responder can close this incident")
}

// Lookups that hit the database in production; package variables so the rule in
// authorizeManageIncident can be unit-tested with stubs.
var (
	incidentInGideonScope = isIncidentInGideonScope
	rosterLeadOfReporter  = specialRolesUsecase.IsRosterLeadOfReporter
)

// validIncidentStatuses are the only values a report's status may take (they
// are also the database's allowed values).
var validIncidentStatuses = map[string]bool{"Open": true, "In Progress": true, "Resolved": true, "Closed": true}

func validateIncidentStatus(status string) error {
	if !validIncidentStatuses[status] {
		return fmt.Errorf("invalid status %q: it must be Open, In Progress, Resolved or Closed", status)
	}
	return nil
}

// authorizeManageIncident decides who may change a report's status: Admin, the
// Gideon of the operation it was filed on, the person it is assigned to, and
// the team lead of whoever filed it (on that operation). Everyone else is
// refused: previously any signed-in account could set any status on any
// report except Closed/Resolved. M&E only reads. Closing / resolving has its
// own stricter rule on top (authorizeCloseIncident), applied by the caller.
//
// C2c: the reporter's permanent Unit Head used to have a branch here too,
// explicitly marked in this comment as transitional ("until unit code is
// removed") — removed now that Team Lead (rosterLeadOfReporter above) is the
// real, permanent equivalent.
func authorizeManageIncident(incident model.Incident, actor userModel.Users) error {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	if incident.AssignedTo != 0 && incident.AssignedTo == actor.ID {
		return nil
	}
	if userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) {
		inScope, err := incidentInGideonScope(incident, actor)
		if err != nil {
			return err
		}
		if inScope {
			return nil
		}
	}
	if incident.OperationId != nil && incident.CreatorId != 0 {
		isLead, err := rosterLeadOfReporter(*incident.OperationId, actor.ID, incident.CreatorId)
		if err != nil {
			return err
		}
		if isLead {
			return nil
		}
	}
	return userUsecase.Forbidden("you can't change the status of this report")
}

func UpdateIncidentStatus(id uint, status string, actor userModel.Users) error {
	if err := validateIncidentStatus(status); err != nil {
		return err
	}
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

	// Only the people responsible for this report may change ANY status on it.
	if err := authorizeManageIncident(incident, actor); err != nil {
		return err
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
	// G2: this path (the status screen) used to leave TimeResolved unset even
	// when closing/resolving a report - CloseIncident (the other close path)
	// already stamped it, so a report closed from here looked exactly like
	// one still open whenever anything read TimeResolved.
	if closing && incident.TimeResolved == nil {
		now := time.Now()
		incident.TimeResolved = &now
	}
	err = db.Save(&incident)
	if err.Error != nil {
		return exception.HandleDBError(err.Error)
	}
	if closing {
		userrepo.UpdateAuditLog(actor, "incident_close", fmt.Sprintf("closed incident %s (%s)", incident.IncidentCode, status))
		notifyIncidentStatus(incident, actor, "Closed")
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
		if isScopedGideon(user) {
			// A Gideon may edit only incidents on an operation they command.
			inScope, sErr := isIncidentInGideonScope(incident, user)
			if sErr != nil {
				return model.Incident{}, sErr
			}
			if !inScope {
				return model.Incident{}, fmt.Errorf("you can only edit incidents on an operation you command: %w", userUsecase.ErrForbidden)
			}
		} else if aErr := userUsecase.AuthorizeActingOnUser(user, incident.CreatorId); aErr != nil {
			return model.Incident{}, aErr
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

// AcceptIncident claims a shared-queue incident for actor - only a
// field-response role may do this (QRF, or access_control/surveillance/
// crowd_control/traffic claiming from their own role's queue), and only an
// incident actually routed to that queue. Uses a conditional UPDATE (WHERE
// assigned_to = 0, plus the queue-membership condition) instead of
// read-then-write, so two responders accepting the same incident at nearly
// the same time can't both succeed — whichever UPDATE actually flips
// assigned_to away from 0 wins, and the loser gets a clear "already
// claimed" error instead of silently overwriting the winner's claim.
//
// A QRF member could previously accept ANY unassigned incident, escalated
// or not — bypassing EscalateIncidentToQRF's own role restriction on who
// may push a report into the QRF queue in the first place. The
// escalated_to_qrf condition below is evaluated by the database as part of
// the same atomic UPDATE, not as a separate read beforehand, so it can't be
// raced or bypassed by a client-supplied flag. Admin and Gideon no longer
// get a bypass here at all (owner decision): neither is a field responder,
// so neither may self-claim an incident just because they command it or
// administer the app — see the comment below.
func AcceptIncident(incidentID uint, actor userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	now := time.Now()

	// status != 'Closed' closes the one gap the assigned_to=0 condition alone
	// didn't cover: an incident closed directly (e.g. by the reporter's Unit
	// Head) without ever going through Escalate/Accept still has
	// assigned_to = 0, so Admin's unconditional bypass below could otherwise
	// "accept" an already-closed record.
	query := db.Model(&model.Incident{}).Where("id = ? AND assigned_to = 0 AND status != ?", incidentID, "Closed")
	if categories := actorRoleCategories(actor); len(categories) > 0 {
		// A field-response role (access_control, surveillance, crowd_control,
		// traffic) may claim an incident reassigned into their own role's
		// queue, the same way a QRF member claims from escalated_to_qrf.
		query = query.Where("escalated_to_qrf = ? OR escalated_role IN ?", true, categories)
	} else if userUsecase.CallerHasRole(actor, userModel.ROLE_QUICK_RESPONSE) {
		query = query.Where("escalated_to_qrf = ?", true)
	} else {
		// Owner decision: incidents must never be self-assigned outside
		// proper dispatch. Admin and Gideon used to be able to Accept ANY
		// unassigned incident (Admin: anywhere; Gideon: anywhere on an
		// operation they command) even though neither is a field responder
		// and the incident was never routed to a queue they're part of -
		// putting their own name on record as the responder while bypassing
		// ReassignIncidentToRole's role restriction entirely. Their real
		// tools stay unchanged: reassign to a role's queue, add a note, or
		// close (see B3) - just never self-claim.
		return model.Incident{}, fmt.Errorf("only a field-response role may accept an incident from its queue: %w", userUsecase.ErrForbidden)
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
	notifyIncidentStatus(incident, actor, "Accepted")
	return incident, nil
}

// ReleaseIncident reverses AcceptIncident: an accepted-then-abandoned report
// (the responder can't actually get to it, was reassigned elsewhere, or the
// operation it was on has since ended) goes back to unassigned in whichever
// queue it came from (escalated_to_qrf / escalated_role are left exactly as
// they were), instead of staying permanently stuck on that one person with
// no way for anyone else to pick it up. G2: this capability did not exist at
// all before — there was no way back to the queue once accepted.
// Conditional UPDATE (WHERE assigned_to = the caller) so releasing can't
// race a status change out from under a close happening at the same moment,
// mirroring AcceptIncident's own claim-race guard.
func ReleaseIncident(incidentID uint, actor userModel.Users) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	if err := db.First(&incident, incidentID).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}
	if incident.Status == "Closed" {
		return model.Incident{}, fmt.Errorf("incident is already closed")
	}
	if incident.AssignedTo == 0 {
		return model.Incident{}, fmt.Errorf("incident is not currently assigned to anyone")
	}

	query := db.Model(&model.Incident{}).Where("id = ? AND assigned_to != 0", incidentID)
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		if userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) {
			inScope, err := isIncidentInGideonScope(incident, actor)
			if err != nil {
				return model.Incident{}, err
			}
			if !inScope {
				return model.Incident{}, fmt.Errorf("you can only release incidents on an operation you command")
			}
		} else if incident.AssignedTo != actor.ID {
			return model.Incident{}, fmt.Errorf("you can only release an incident assigned to you")
		}
	}

	result := query.Updates(map[string]interface{}{
		"qrf_status":  "Pending",
		"assigned_to": 0,
	})
	if result.Error != nil {
		return model.Incident{}, exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident is no longer assigned to you")
	}

	if err := db.First(&incident, incidentID).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(actor, "incident_release", fmt.Sprintf("released incident %s back to the queue", incident.IncidentCode))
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
	notifyIncidentStatus(incident, actor, "En Route")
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
	notifyIncidentStatus(incident, actor, "On Scene")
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
	// Adds the closing note to whatever was already recorded (AddIncidentNote,
	// the reporting officer's own notes, earlier escalations) instead of
	// overwriting it — this used to replace incident.Notes outright, so
	// closing a report could silently erase everything written about it
	// before that point.
	if notes != "" {
		stamped := timeutil.StampNow() + " [CLOSED]: " + notes
		if incident.Notes != "" {
			incident.Notes = incident.Notes + "\n" + stamped
		} else {
			incident.Notes = stamped
		}
	}
	incident.ActionTaken = actionTaken
	incident.Outcome = outcome
	incident.NameOfResponder = user.Firstname + " " + user.Lastname

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	userrepo.UpdateAuditLog(user, "incident_close", fmt.Sprintf("closed incident %s (%s)", incident.IncidentCode, resolutionType))
	notifyIncidentStatus(incident, user, "Closed")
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
		incident.Notes = incident.Notes + "\n" + timeutil.StampNow() + ": " + note
	} else {
		incident.Notes = timeutil.StampNow() + ": " + note
	}

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	userrepo.UpdateAuditLog(actor, "incident_note", fmt.Sprintf("added a note to incident %s", incident.IncidentCode))
	return incident, nil
}

// UploadIncidentMedia decodes a base64 data URI and uploads it to S3,
// returning the public URL, so a report screen can upload each captured
// photo/video/audio file up front and submit real URLs in its media_urls
// field — instead of what several report screens were doing (traffic,
// access control, surveillance): sending the phone's own local, temporary
// file path straight through as if it were already a real link, which
// worked nowhere outside that one phone and vanished the moment the app's
// cache was cleared. Synchronous, same as crowd_control's own equivalent
// (crowd_control.UploadMedia) this mirrors, because the caller needs the
// real URL back before it can be included in the report it's about to file.
func UploadIncidentMedia(mediaDataURI string) (string, error) {
	data, contentType, err := misc.ParseBase64Image(mediaDataURI)
	if err != nil {
		return "", fmt.Errorf("invalid media data: %w", err)
	}
	link, err := misc.UploadItemToS3(data, contentType, map[string]string{
		"path_prefix": "incident_media/",
	})
	if err != nil {
		// G7f: was %w-wrapping the raw S3/AWS SDK error, which can include
		// bucket/region/credential-shaped text - a clean message here, the
		// real error still goes to the server's own log via the %v below.
		log.Printf("incident media upload to S3 failed: %v", err)
		return "", errors.New("failed to upload media, please try again")
	}
	return link, nil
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

	// A7c: this used to upload in a background goroutine, only ever logged
	// on failure - the caller always got back the incident as if the media
	// were attached even when it never made it to S3, and nobody was ever
	// told. Uploading here, before the save, means a failure is a real error
	// the caller sees immediately.
	data, contentType, err2 := misc.ParseBase64Image(mediaBase64)
	if err2 != nil {
		return model.Incident{}, fmt.Errorf("could not read the attached media: %w", err2)
	}
	link, err2 := misc.UploadItemToS3(data, contentType, map[string]string{
		"path_prefix": "incident_media/",
	})
	if err2 != nil {
		return model.Incident{}, fmt.Errorf("media could not be attached: %w", err2)
	}
	if incident.MediaURLs != "" {
		incident.MediaURLs = incident.MediaURLs + "," + link
	} else {
		incident.MediaURLs = link
	}
	if err := db.Save(&incident).Error; err != nil {
		return model.Incident{}, exception.HandleDBError(err)
	}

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

// incidentsByCreatorIDs is the shared "every incident filed by one of these
// people" query behind GetIncidentsByTeamLead (a Team Lead's own team) -
// scopedOpIds/scoped narrow it further for a scoped Gideon.
//
// C2c: GetIncidentsByUnitID (the Unit Head equivalent this helper used to
// also serve) was removed outright along with the rest of the retired units
// system, rather than swapped - it was inherently unit-scoped (took a unit
// id), with no Team Lead equivalent to swap in; GetIncidentsByTeamLead is a
// genuinely separate function, not a drop-in replacement for this one.
func incidentsByCreatorIDs(userIDs []uint, scopedOpIds []uint, scoped bool) ([]model.Incident, error) {
	db := database.GetDB()
	var incidents []model.Incident
	q := db.Preload(clause.Associations).Where("creator_id IN ?", userIDs)
	if scoped {
		q = q.Where("operation_id IN ?", scopedOpIds)
	}
	if err := q.Order("created_at DESC").Find(&incidents).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// GetIncidentsByTeamLead returns every incident filed by a member of any
// operation+role group actor currently leads - the Team Lead equivalent of
// GetIncidentsByUnitID, which only a permanent Unit Head could use. Unlike
// that function, there is no separate id to pass in: it's always "whoever
// actor currently leads", the same scope GetMyLeadershipDashboardQuery
// already shows them on the frontend.
func GetIncidentsByTeamLead(actor userModel.Users) ([]model.Incident, error) {
	isLead, err := specialRolesUsecase.IsCurrentlyATeamLead(actor.ID)
	if err != nil {
		return nil, err
	}
	if !isLead {
		return nil, fmt.Errorf("you are not currently leading a team")
	}
	memberIDs, err := specialRolesUsecase.GetUserIdsLedBy(actor.ID)
	if err != nil {
		return nil, err
	}
	if len(memberIDs) == 0 {
		return []model.Incident{}, nil
	}

	// A scoped Gideon who also happens to be leading a team sees only the
	// overlap - same narrowing GetIncidentsByUnitID applies for a Unit Head.
	scopedOpIds, scoped, sErr := scopedGideonOperationIds(actor)
	if sErr != nil {
		return nil, sErr
	}
	if scoped && len(scopedOpIds) == 0 {
		return []model.Incident{}, nil
	}
	return incidentsByCreatorIDs(memberIDs, scopedOpIds, scoped)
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
	// G2: EscalateIncidentToQRF (right below) already refuses a Closed
	// incident - this sibling function never got the same guard, so a
	// closed, already-resolved report could still be escalated to Admin.
	if incident.Status == "Closed" {
		return model.Incident{}, fmt.Errorf("incident is already closed")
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
	incident.Notes = incident.Notes + "\n[ESCALATED TO ADMIN] " + timeutil.StampNow()
	incident.AssignedBy = escalatedBy.ID

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}

	// Notify Admin via Broadcast — scoped to that role, not system-wide
	// (UnitId=0 with no Targets would otherwise reach everyone). Other
	// operations' Gideons are deliberately not told: a Gideon is
	// operation-only.
	go func() {
		defer safego.Recover("usecase.EscalateIncidentToAdmin")

		adminRole := string(userModel.ROLE_ADMIN)
		broadcast := broadcastModel.Broadcast{
			Title:   "URGENT: Incident Escalated",
			Message: fmt.Sprintf("Incident %s has been escalated to Admin level by %s %s. Severity: CRITICAL.", incident.IncidentCode, escalatedBy.Firstname, escalatedBy.Lastname),
			Type:    "text",
			Targets: []broadcastModel.BroadcastTarget{
				{RoleName: &adminRole},
			},
		}

		if _, err := broadcastUsecase.SystemNotifyRole(broadcast, escalatedBy, "escalated an incident to Admin: "+incident.IncidentCode); err != nil {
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
	newNotes := incident.Notes + "\n[ESCALATED TO QRF] " + timeutil.StampNow()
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
		defer safego.Recover("usecase.EscalateIncidentToQRF")

		qrfRole := string(userModel.ROLE_QUICK_RESPONSE)
		broadcast := broadcastModel.Broadcast{
			Title:   "New QRF Escalation",
			Message: fmt.Sprintf("Incident %s (%s) has been escalated to Quick Response by %s %s.", incident.IncidentCode, incident.ReportType, escalatedBy.Firstname, escalatedBy.Lastname),
			Type:    "text",
			Targets: []broadcastModel.BroadcastTarget{
				{RoleName: &qrfRole},
			},
		}
		if _, err := broadcastUsecase.SystemNotifyRole(broadcast, escalatedBy, "escalated an incident to QRF: "+incident.IncidentCode); err != nil {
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
//
// A Gideon (operation-only) sees only the queued incidents that belong to an
// operation they command.
func GetQRFEscalationQueue(actor userModel.Users) ([]model.Incident, error) {
	db := database.GetDB()
	var incidents []model.Incident
	q := db.Preload(clause.Associations).
		Where("escalated_to_qrf = ? AND assigned_to = 0 AND status != ?", true, "Closed")
	opIds, scoped, sErr := scopedGideonOperationIds(actor)
	if sErr != nil {
		return nil, sErr
	}
	if scoped {
		if len(opIds) == 0 {
			return []model.Incident{}, nil
		}
		q = q.Where("operation_id IN ?", opIds)
	}
	err := q.Order("created_at DESC").Find(&incidents).Error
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
	if actor.IsMonitoringOnly() {
		db = withoutTransportReports(db)
	}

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

	newNotes := incident.Notes + "\n[REASSIGNED TO " + strings.ToUpper(role) + "] " + timeutil.StampNow()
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
	userrepo.UpdateAuditLog(reassignedBy, "incident_reassign", fmt.Sprintf("reassigned incident %s to %s", incident.IncidentCode, role))

	// Notify every holder of that role — scoped by role name, not
	// system-wide, same targeting mechanism used for escalate-to-QRF.
	go func() {
		defer safego.Recover("usecase.ReassignIncidentToRole")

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
func GetRoleEscalationQueue(role string, actor userModel.Users) ([]model.Incident, error) {
	if role == model.ReportTypeQRF {
		return GetQRFEscalationQueue(actor)
	}
	if _, ok := reassignableRoleFunctions[role]; !ok {
		return nil, fmt.Errorf("invalid role: must be one of qrf, access_control, crowd_control, surveillance, traffic")
	}
	db := database.GetDB()
	var incidents []model.Incident
	q := db.Preload(clause.Associations).
		Where("escalated_role = ? AND assigned_to = 0 AND status != ?", role, "Closed")
	opIds, scoped, sErr := scopedGideonOperationIds(actor)
	if sErr != nil {
		return nil, sErr
	}
	if scoped {
		if len(opIds) == 0 {
			return []model.Incident{}, nil
		}
		q = q.Where("operation_id IN ?", opIds)
	}
	err := q.Order("created_at DESC").Find(&incidents).Error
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
