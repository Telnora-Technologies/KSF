package usecase

import (
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/rule_engine/model"
	shiftsModel "github.com/ksf-service/pkg/shifts/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/geo"
	"github.com/ksf-service/utils/safego"
	"gorm.io/gorm"
)

// auditTrigger writes a single audit-trail line for something that happened
// to a Trigger. Mirrors blacklist_usecase.go's auditBlacklist helper. Trigger
// actions aren't about any one person, so targetUserID is always 0 — same
// convention already used for the non-person-targeted organization/department
// audit lines.
func auditTrigger(actor userModel.Users, trigger *model.Trigger, action, text string) {
	userrepo.UpdateAuditLogAbout(actor, 0, action, text)
}

func CreateTrigger(req model.CreateTriggerRequest, actor userModel.Users) (model.Trigger, error) {
	if err := req.Validate(); err != nil {
		return model.Trigger{}, err
	}
	db := database.GetDB()
	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}
	trigger := model.Trigger{
		Name:             req.Name,
		ConditionType:    req.ConditionType,
		ThresholdValue:   req.ThresholdValue,
		EscalationTarget: req.EscalationTarget,
		IsActive:         isActive,
		CreatorID:        actor.ID,
	}
	if err := db.Create(&trigger).Error; err != nil {
		return model.Trigger{}, exception.HandleDBError(err)
	}

	auditTrigger(actor, &trigger, "trigger_create",
		fmt.Sprintf("%s created the trigger %q (%s, threshold %q, escalates to %s)",
			actor.AuditName(), trigger.Name, trigger.ConditionType, trigger.ThresholdValue, trigger.EscalationTarget))

	return trigger, nil
}

func ListTriggers() ([]model.Trigger, error) {
	db := database.GetDB()
	var triggers []model.Trigger
	if err := db.Find(&triggers).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return triggers, nil
}

func UpdateTrigger(id uint, req model.CreateTriggerRequest, actor userModel.Users) (model.Trigger, error) {
	db := database.GetDB()
	var trigger model.Trigger
	if err := db.First(&trigger, id).Error; err != nil {
		return model.Trigger{}, exception.HandleDBError(err)
	}

	before := trigger // shallow copy for the before -> after audit wording

	if req.Name != "" {
		trigger.Name = req.Name
	}
	if req.ConditionType != "" {
		if !model.IsValidConditionType(req.ConditionType) {
			return model.Trigger{}, fmt.Errorf("condition_type must be one of: blacklist_match, gps_anomaly, incident_frequency, missed_checkin")
		}
		trigger.ConditionType = req.ConditionType
	}
	if req.ThresholdValue != "" {
		trigger.ThresholdValue = req.ThresholdValue
	}
	if req.EscalationTarget != "" {
		trigger.EscalationTarget = req.EscalationTarget
	}
	if req.IsActive != nil {
		trigger.IsActive = *req.IsActive
	}

	if err := db.Save(&trigger).Error; err != nil {
		return model.Trigger{}, exception.HandleDBError(err)
	}

	var changes []string
	if before.Name != trigger.Name {
		changes = append(changes, fmt.Sprintf("name %q -> %q", before.Name, trigger.Name))
	}
	if before.ConditionType != trigger.ConditionType {
		changes = append(changes, fmt.Sprintf("condition_type %q -> %q", before.ConditionType, trigger.ConditionType))
	}
	if before.ThresholdValue != trigger.ThresholdValue {
		changes = append(changes, fmt.Sprintf("threshold %q -> %q", before.ThresholdValue, trigger.ThresholdValue))
	}
	if before.EscalationTarget != trigger.EscalationTarget {
		changes = append(changes, fmt.Sprintf("escalation target %q -> %q", before.EscalationTarget, trigger.EscalationTarget))
	}
	if before.IsActive != trigger.IsActive {
		changes = append(changes, fmt.Sprintf("active %t -> %t", before.IsActive, trigger.IsActive))
	}
	changeText := "no fields changed"
	if len(changes) > 0 {
		changeText = strings.Join(changes, ", ")
	}
	auditTrigger(actor, &trigger, "trigger_edit",
		fmt.Sprintf("%s edited the trigger %q: %s", actor.AuditName(), trigger.Name, changeText))

	return trigger, nil
}

// DeleteTrigger removes a Trigger. TriggerLog rows referencing it are
// historical records, not live dependents, and are left in place — matching
// how other historical logs in this codebase survive their parent's deletion.
// A hard FK constraint from an earlier AutoMigrate does still exist on
// trigger_logs.trigger_id, so the database itself can refuse a delete while
// logs exist; that DB error is translated into a clear message instead of a
// raw SQL error rather than being pre-emptively blocked here.
func DeleteTrigger(id uint, actor userModel.Users) error {
	db := database.GetDB()
	var trigger model.Trigger
	if err := db.First(&trigger, id).Error; err != nil {
		return exception.HandleDBError(err)
	}

	if err := db.Delete(&trigger).Error; err != nil {
		return exception.HandleDBError(err)
	}

	auditTrigger(actor, &trigger, "trigger_delete",
		fmt.Sprintf("%s deleted the trigger %q", actor.AuditName(), trigger.Name))

	return nil
}

func GetTriggerLogs() ([]model.TriggerLog, error) {
	db := database.GetDB()
	var logs []model.TriggerLog
	if err := db.Preload("Trigger").Order("created_at DESC").Find(&logs).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return logs, nil
}

// ProcessRules evaluates all active rules against an incident
func ProcessRules(incident incidentModel.Incident) {
	defer safego.Recover("rule_engine.ProcessRules")
	db := database.GetDB()
	var triggers []model.Trigger
	if err := db.Where("is_active = ?", true).Find(&triggers).Error; err != nil {
		log.Println("Error fetching triggers:", err)
		return
	}

	for _, trigger := range triggers {
		switch trigger.ConditionType {
		case model.CONDITION_BLACKLIST_MATCH:
			evaluateBlacklistMatch(trigger, incident)
		case model.CONDITION_INCIDENT_FREQUENCY:
			evaluateIncidentFrequency(trigger, incident)
		case model.CONDITION_MISSED_CHECKIN:
			evaluateMissedCheckIn(trigger)
		case model.CONDITION_GPS_ANOMALY:
			evaluateGPSAnomaly(trigger)
		}
	}
}

// ProcessTimeBasedRules evaluates the two trigger types that have nothing to
// do with any one incident (missed check-in, GPS anomaly) - ProcessRules
// only ever runs when someone happens to file an incident report, so on a
// quiet day (or even a busy one, between reports) these two condition types
// never got evaluated at all, no matter how overdue a check-in was or how
// implausible a GPS jump was. Meant to be called on its own periodic ticker
// (see cmd.StartRuleEngineScheduler), independent of incident filing.
func ProcessTimeBasedRules() {
	defer safego.Recover("rule_engine.ProcessTimeBasedRules")
	db := database.GetDB()
	var triggers []model.Trigger
	if err := db.Where("is_active = ?", true).Find(&triggers).Error; err != nil {
		log.Println("Error fetching triggers:", err)
		return
	}

	for _, trigger := range triggers {
		switch trigger.ConditionType {
		case model.CONDITION_MISSED_CHECKIN:
			evaluateMissedCheckIn(trigger)
		case model.CONDITION_GPS_ANOMALY:
			evaluateGPSAnomaly(trigger)
		}
	}
}

// escapeLikeWildcards escapes MySQL LIKE's own wildcard characters so a
// value that merely CONTAINS "%" or "_" is matched literally instead of as
// a pattern.
func escapeLikeWildcards(s string) string {
	replacer := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return replacer.Replace(s)
}

func evaluateBlacklistMatch(trigger model.Trigger, incident incidentModel.Incident) {
	isBlacklisted := false
	var reason, subject string

	// Check by IDs if available
	if incident.SuspectID != nil || incident.OtherSuspectID != nil {
		found, _ := blacklistUsecase.IsBlacklisted(incident.SuspectID, incident.OtherSuspectID)
		if found {
			isBlacklisted = true
			reason = "Matched by ID in blacklist"
			subject = fmt.Sprintf("bl:id:%s:%s", uintPtrStr(incident.SuspectID), uintPtrStr(incident.OtherSuspectID))
		}
	}

	// If not matched by ID, try matching by name or vehicle plate
	if !isBlacklisted {
		db := database.GetDB()
		var count int64
		// This is a simplified name/plate match as per M&E.md
		if incident.SuspectName != "" {
			// Escape LIKE's own wildcard characters in attacker/user-controlled
			// input — otherwise a suspect name containing a bare "%" or "_"
			// (e.g. from a copy-pasted report) matches far more broadly than
			// intended and can fire a blacklist escalation for the wrong person.
			namePattern := "%" + escapeLikeWildcards(incident.SuspectName) + "%"
			db.Table("blacklist_entries").
				Joins("LEFT JOIN other_users ON blacklist_entries.other_user_id = other_users.id").
				Joins("LEFT JOIN users ON blacklist_entries.user_id = users.id").
				Where(strings.ReplaceAll("other_users.name LIKE ? ESCAPE @E OR users.firstname LIKE ? ESCAPE @E OR users.lastname LIKE ? ESCAPE @E", "@E", likeEscapeClause(db)), namePattern, namePattern, namePattern).
				Count(&count)
			if count > 0 {
				isBlacklisted = true
				reason = "Matched suspect name: " + incident.SuspectName
				subject = "bl:name:" + strings.ToLower(strings.TrimSpace(incident.SuspectName))
			}
		}

		if !isBlacklisted && incident.VehiclePlate != "" {
			db.Table("blacklist_entries").
				Joins("LEFT JOIN other_users ON blacklist_entries.other_user_id = other_users.id").
				Where("other_users.plate_number = ?", incident.VehiclePlate).
				Count(&count)
			if count > 0 {
				isBlacklisted = true
				reason = "Matched vehicle plate: " + incident.VehiclePlate
				subject = "bl:plate:" + strings.ToLower(strings.TrimSpace(incident.VehiclePlate))
			}
		}
	}

	if isBlacklisted {
		if firedRecently(trigger.ID, subject, repeatAlertWindow) {
			return // the same person/plate already raised this alert within the last hour
		}
		fireTriggerRef(trigger, &incident.ID, incident.SuspectID, reason, subject)
	}
}

// evaluateIncidentFrequency counts how many incidents have been reported in
// the SAME real-world zone (IncidentLocation.Region) within the time window,
// including the incident that just triggered this evaluation.
//
// It deliberately does NOT group by incident_location_id: every incident
// report creates a brand-new IncidentLocation row (see NewReportFromRequest's
// own comment — "The location record gets a fresh id too"), so
// incident_location_id is a unique-per-report surrogate key that is never
// shared across two different incidents even when they happened at the exact
// same address. Grouping by that column meant this query could only ever
// count the incident against itself (count == 1), so with any threshold >= 2
// the rule could never fire. Region is the coarser, more likely-to-match
// "same zone" concept (Address is more prone to minor formatting variance),
// so it's used as the grouping key here.
func evaluateIncidentFrequency(trigger model.Trigger, incident incidentModel.Incident) {
	threshold, _ := strconv.Atoi(trigger.ThresholdValue)
	if threshold == 0 {
		threshold = 3 // Default
	}

	region := ""
	if incident.IncidentLocation != nil {
		region = incident.IncidentLocation.Region
	} else if incident.IncidentLocationID != nil {
		// Defensive fallback for a caller that only populated the ID, not the
		// in-memory association — look the region up by that id.
		var loc incidentModel.IncidentLocation
		db := database.GetDB()
		if err := db.First(&loc, *incident.IncidentLocationID).Error; err == nil {
			region = loc.Region
		}
	}
	if region == "" {
		return
	}

	db := database.GetDB()
	var count int64
	window := time.Now().Add(-15 * time.Minute)

	db.Model(&incidentModel.Incident{}).
		Joins("JOIN incident_locations ON incident_locations.id = incidents.incident_location_id").
		Where("incident_locations.region = ? AND incidents.created_at > ?", region, window).
		Count(&count)

	if int(count) >= threshold {
		subject := "freq:" + strings.ToLower(incident.Type) + ":" + strings.ToLower(region)
		if firedRecently(trigger.ID, subject, repeatAlertWindow) {
			return // the same kind of incident in the same zone already raised this within the last hour
		}
		fireTriggerRef(trigger, &incident.ID, nil, fmt.Sprintf("High frequency: %d incidents in this zone within 15 mins", count), subject)
	}
}

// evaluateMissedCheckIn fires for any shift whose start time has passed
// (plus the grace window) with no check-in recorded. It also flips the
// shift's own Status to MissedCheckIn — a value the schema already defines
// but nothing previously set — so it stops being re-evaluated on every
// later incident submission, and so attendance/compliance reporting
// elsewhere can see it.
func evaluateMissedCheckIn(trigger model.Trigger) {
	db := database.GetDB()

	graceMinutes, err := strconv.Atoi(trigger.ThresholdValue)
	if err != nil || graceMinutes <= 0 {
		graceMinutes = int(shiftsModel.CheckInGraceWindow.Minutes())
	}
	cutoff := time.Now().Add(-time.Duration(graceMinutes) * time.Minute)

	var shifts []shiftsModel.Shift
	if err := db.Where(
		"check_in_time IS NULL AND start_time < ? AND status NOT IN ?",
		cutoff,
		[]string{shiftsModel.ShiftStatusCancelled, shiftsModel.ShiftStatusCompleted, shiftsModel.ShiftStatusMissedCheckIn},
	).Find(&shifts).Error; err != nil {
		log.Println("Error fetching shifts for missed_checkin rule:", err)
		return
	}

	for _, shift := range shifts {
		if err := db.Model(&shiftsModel.Shift{}).Where("id = ?", shift.ID).
			Update("status", shiftsModel.ShiftStatusMissedCheckIn).Error; err != nil {
			log.Println("Error marking shift as MissedCheckIn:", err)
			continue
		}
		details := fmt.Sprintf("Missed check-in for shift %q, scheduled %s", shift.Name, shift.StartTime.Format("2006-01-02 15:04"))
		fireTrigger(trigger, nil, shift.AssignedPersonnelId, details)
	}
}

// evaluateGPSAnomaly flags an implausible jump between a user's two most
// recent location pings (default: faster than 150 km/h) — a real signal
// derived from LocationHistory, not a placeholder. Only checks personnel
// currently on an Active shift. A cooldown against TriggerLog stops the
// same stale pair of pings from re-firing every time an unrelated incident
// elsewhere triggers rule evaluation.
func evaluateGPSAnomaly(trigger model.Trigger) {
	db := database.GetDB()

	speedThresholdKmh := 150.0
	if v, err := strconv.ParseFloat(trigger.ThresholdValue, 64); err == nil && v > 0 {
		speedThresholdKmh = v
	}

	var activeShifts []shiftsModel.Shift
	if err := db.Where("status = ? AND assigned_personnel_id IS NOT NULL", shiftsModel.ShiftStatusActive).
		Find(&activeShifts).Error; err != nil {
		log.Println("Error fetching active shifts for gps_anomaly rule:", err)
		return
	}

	cooldown := time.Now().Add(-gpsAnomalyCooldown)

	for _, shift := range activeShifts {
		if shift.AssignedPersonnelId == nil {
			continue
		}
		userId := *shift.AssignedPersonnelId

		var pings []userModel.LocationHistory
		if err := db.Where("user_id = ?", userId).Order("created_at DESC").Limit(2).Find(&pings).Error; err != nil || len(pings) < 2 {
			continue
		}
		latest, prev := pings[0], pings[1]

		seconds := latest.CreatedAt.Sub(prev.CreatedAt).Seconds()
		if seconds <= 0 {
			continue
		}
		distanceKm := geo.HaversineKm(prev.Latitude, prev.Longitude, latest.Latitude, latest.Longitude)
		speedKmh := distanceKm / (seconds / 3600)
		if speedKmh < speedThresholdKmh {
			continue
		}

		var alreadyLogged model.TriggerLog
		if db.Where("trigger_id = ? AND related_user_id = ? AND created_at > ?", trigger.ID, userId, cooldown).
			First(&alreadyLogged).Error == nil {
			continue // already alerted on this anomaly within the cooldown window
		}

		// Never report the same pair of pings twice (identified by the newest ping's id).
		subject := fmt.Sprintf("gps:%d", latest.ID)
		if firedRecently(trigger.ID, subject, 0) {
			continue
		}

		details := fmt.Sprintf("GPS anomaly: implied speed %.0f km/h (%.1f km in %.0fs) between consecutive pings", speedKmh, distanceKm, seconds)
		fireTriggerRef(trigger, nil, &userId, details, subject)
	}
}

// How long an identical blacklist / incident-frequency alert is held back, and the
// per-person cooldown for GPS anomalies.
const (
	repeatAlertWindow  = 60 * time.Minute
	gpsAnomalyCooldown = 6 * time.Hour
)

func uintPtrStr(v *uint) string {
	if v == nil {
		return "0"
	}
	return strconv.FormatUint(uint64(*v), 10)
}

// firedRecently says whether this trigger already logged an alert about the same
// subject. window 0 means "ever".
func firedRecently(triggerID uint, subject string, window time.Duration) bool {
	if subject == "" {
		return false
	}
	if len(subject) > 120 {
		subject = subject[:120]
	}
	q := database.GetDB().Model(&model.TriggerLog{}).Where("trigger_id = ? AND subject_ref = ?", triggerID, subject)
	if window > 0 {
		q = q.Where("created_at > ?", time.Now().Add(-window))
	}
	var n int64
	if err := q.Count(&n).Error; err != nil {
		return false // cannot tell: alert as before rather than stay silent
	}
	return n > 0
}

func fireTrigger(trigger model.Trigger, incidentID *int, userID *uint, details string) {
	fireTriggerRef(trigger, incidentID, userID, details, "")
}

func fireTriggerRef(trigger model.Trigger, incidentID *int, userID *uint, details, subject string) {
	db := database.GetDB()
	var iID *uint
	if incidentID != nil {
		val := uint(*incidentID)
		iID = &val
	}

	logEntry := model.TriggerLog{
		TriggerID:         trigger.ID,
		RelatedIncidentID: iID,
		RelatedUserID:     userID,
		Details:           details,
	}
	if subject != "" {
		if len(subject) > 120 {
			subject = subject[:120]
		}
		logEntry.SubjectRef = &subject
	}
	if err := db.Create(&logEntry).Error; err != nil {
		log.Printf("TRIGGER FIRED but failed to persist its TriggerLog: [%s] %s -> %v", trigger.Name, details, err)
	}
	log.Printf("TRIGGER FIRED: [%s] %s -> Escalating to %s", trigger.Name, details, trigger.EscalationTarget)

	// A rule actually firing/escalating is itself audit-worthy. It isn't about
	// any one person (targetUserID 0, same convention as the non-person-targeted
	// organization/department audit lines), but every audit row must still be
	// filed under a real actor, so it's attributed to whoever created the rule.
	// (auditTrigger/UpdateAuditLogAbout already persists asynchronously, so this
	// only needs to block on looking the creator up.)
	var creator userModel.Users
	if err := db.First(&creator, trigger.CreatorID).Error; err != nil {
		log.Printf("TRIGGER FIRED: [%s] could not find creator user #%d to attribute audit trail to: %v", trigger.Name, trigger.CreatorID, err)
	} else {
		auditTrigger(creator, &trigger, "trigger_fired",
			fmt.Sprintf("Trigger %q fired: %s (escalated to %s)", trigger.Name, details, trigger.EscalationTarget))
	}

	// Escalate to exactly the role the trigger names — never system-wide.
	// EscalationTarget is the display value picked in the Add Trigger form
	// ("QRF"/"Gideon"/"Admin"), which doesn't match the actual role_name
	// values (quick_response/gideon/admin) the Broadcast targeting system
	// uses, so it has to be mapped rather than passed through directly.
	roleName, ok := escalationTargetRoleNames[trigger.EscalationTarget]
	if ok {
		go func() {
			defer safego.Recover("usecase.fireTrigger")

			// Was looking up user_name = "admin" literally — any deployment
			// whose seeded admin account isn't named exactly that (renamed,
			// multiple admins, different seed data) got a zero-value
			// systemUser here, which BroadCastMessage's own authorization
			// check then silently rejected (return value discarded), so the
			// escalation broadcast never went out and nothing logged why.
			// Looks up by the Admin role instead of a hardcoded username,
			// and now logs both failure points.
			var adminRoleId uint
			if err := db.Model(&userModel.Roles{}).Where("name = ?", userModel.ROLE_ADMIN).Pluck("id", &adminRoleId).Error; err != nil || adminRoleId == 0 {
				log.Printf("TRIGGER FIRED: [%s] could not look up admin role: %v", trigger.Name, err)
				return
			}
			var systemUser userModel.Users
			if err := db.Joins("JOIN user_roles ON user_roles.user_id = users.id").
				Where("user_roles.role_id = ?", adminRoleId).
				First(&systemUser).Error; err != nil {
				log.Printf("TRIGGER FIRED: [%s] could not find an admin user to send escalation broadcast as: %v", trigger.Name, err)
				return
			}
			if err := systemUser.GetRoles(); err != nil {
				log.Printf("TRIGGER FIRED: [%s] could not load admin user's roles: %v", trigger.Name, err)
				return
			}

			broadcast := broadcastModel.Broadcast{
				Title:   fmt.Sprintf("RULE ENGINE: %s", trigger.Name),
				Message: fmt.Sprintf("Trigger '%s' fired: %s. Escalated to: %s", trigger.Name, details, trigger.EscalationTarget),
				Type:    "text",
				Targets: []broadcastModel.BroadcastTarget{{RoleName: &roleName}},
			}
			if _, err := broadcastUsecase.BroadCastMessage(broadcast, systemUser); err != nil {
				log.Printf("TRIGGER FIRED: [%s] escalation broadcast failed: %v", trigger.Name, err)
			}
		}()
	} else if trigger.EscalationTarget != "" {
		log.Printf("TRIGGER FIRED: [%s] unrecognized escalation target %q, no broadcast sent", trigger.Name, trigger.EscalationTarget)
	}
}

// escalationTargetRoleNames maps the display values used in the Add Trigger
// form to the actual role names the Broadcast targeting system understands.
var escalationTargetRoleNames = map[string]string{
	"QRF":    string(userModel.ROLE_QUICK_RESPONSE),
	"Gideon": string(userModel.ROLE_GIDEON),
	"Admin":  string(userModel.ROLE_ADMIN),
}

// likeEscapeClause is the text after ESCAPE for a LIKE search whose wildcards were escaped with a backslash. MySQL reads a
// backslash inside a string as an escape itself, so it needs two; SQLite (used by the tests) needs exactly one character.
func likeEscapeClause(db *gorm.DB) string {
	if db != nil && db.Dialector != nil && db.Dialector.Name() == "sqlite" {
		return `'\'`
	}
	return `'\\'`
}
