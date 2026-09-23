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
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/geo"
	"github.com/ksf-service/utils/safego"
)

func CreateTrigger(req model.CreateTriggerRequest, creatorId uint) (model.Trigger, error) {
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
		CreatorID:        creatorId,
	}
	if err := db.Create(&trigger).Error; err != nil {
		return model.Trigger{}, exception.HandleDBError(err)
	}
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

func UpdateTrigger(id uint, req model.CreateTriggerRequest) (model.Trigger, error) {
	db := database.GetDB()
	var trigger model.Trigger
	if err := db.First(&trigger, id).Error; err != nil {
		return model.Trigger{}, exception.HandleDBError(err)
	}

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
	return trigger, nil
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

// escapeLikeWildcards escapes MySQL LIKE's own wildcard characters so a
// value that merely CONTAINS "%" or "_" is matched literally instead of as
// a pattern.
func escapeLikeWildcards(s string) string {
	replacer := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return replacer.Replace(s)
}

func evaluateBlacklistMatch(trigger model.Trigger, incident incidentModel.Incident) {
	isBlacklisted := false
	var reason string

	// Check by IDs if available
	if incident.SuspectID != nil || incident.OtherSuspectID != nil {
		found, _ := blacklistUsecase.IsBlacklisted(incident.SuspectID, incident.OtherSuspectID)
		if found {
			isBlacklisted = true
			reason = "Matched by ID in blacklist"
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
				Where("other_users.name LIKE ? ESCAPE '\\\\' OR users.firstname LIKE ? ESCAPE '\\\\' OR users.lastname LIKE ? ESCAPE '\\\\'", namePattern, namePattern, namePattern).
				Count(&count)
			if count > 0 {
				isBlacklisted = true
				reason = "Matched suspect name: " + incident.SuspectName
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
			}
		}
	}

	if isBlacklisted {
		fireTrigger(trigger, &incident.ID, incident.SuspectID, reason)
	}
}

func evaluateIncidentFrequency(trigger model.Trigger, incident incidentModel.Incident) {
	threshold, _ := strconv.Atoi(trigger.ThresholdValue)
	if threshold == 0 {
		threshold = 3 // Default
	}

	db := database.GetDB()
	var count int64
	window := time.Now().Add(-15 * time.Minute)

	if incident.IncidentLocationID != nil {
		db.Model(&incidentModel.Incident{}).
			Where("incident_location_id = ? AND created_at > ?", *incident.IncidentLocationID, window).
			Count(&count)

		if int(count) >= threshold {
			fireTrigger(trigger, &incident.ID, nil, fmt.Sprintf("High frequency: %d incidents in this zone within 15 mins", count))
		}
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

	cooldown := time.Now().Add(-30 * time.Minute)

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

		details := fmt.Sprintf("GPS anomaly: implied speed %.0f km/h (%.1f km in %.0fs) between consecutive pings", speedKmh, distanceKm, seconds)
		fireTrigger(trigger, nil, &userId, details)
	}
}

func fireTrigger(trigger model.Trigger, incidentID *int, userID *uint, details string) {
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
	if err := db.Create(&logEntry).Error; err != nil {
		log.Printf("TRIGGER FIRED but failed to persist its TriggerLog: [%s] %s -> %v", trigger.Name, details, err)
	}
	log.Printf("TRIGGER FIRED: [%s] %s -> Escalating to %s", trigger.Name, details, trigger.EscalationTarget)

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
