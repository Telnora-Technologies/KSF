package usecase

import (
	"fmt"
	"log"
	"strconv"
	"time"

	"github.com/ksf-service/config/database"
	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	blacklistUsecase "github.com/ksf-service/pkg/blacklist/usecase"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/rule_engine/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
)

func CreateTrigger(req model.CreateTriggerRequest, creatorId uint) (model.Trigger, error) {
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
		}
	}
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
			db.Table("blacklist_entries").
				Joins("LEFT JOIN other_users ON blacklist_entries.other_user_id = other_users.id").
				Joins("LEFT JOIN users ON blacklist_entries.user_id = users.id").
				Where("other_users.name LIKE ? OR users.firstname LIKE ? OR users.lastname LIKE ?", "%"+incident.SuspectName+"%", "%"+incident.SuspectName+"%", "%"+incident.SuspectName+"%").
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
	db.Create(&logEntry)
	log.Printf("TRIGGER FIRED: [%s] %s -> Escalating to %s", trigger.Name, details, trigger.EscalationTarget)

	// Escalate to exactly the role the trigger names — never system-wide.
	// EscalationTarget is the display value picked in the Add Trigger form
	// ("QRF"/"Gideon"/"Admin"), which doesn't match the actual role_name
	// values (quick_response/gideon/admin) the Broadcast targeting system
	// uses, so it has to be mapped rather than passed through directly.
	roleName, ok := escalationTargetRoleNames[trigger.EscalationTarget]
	if ok {
		go func() {
			var systemUser userModel.Users
			db.Where("user_name = ?", "admin").First(&systemUser) // Use system admin as creator

			broadcast := broadcastModel.Broadcast{
				Title:   fmt.Sprintf("RULE ENGINE: %s", trigger.Name),
				Message: fmt.Sprintf("Trigger '%s' fired: %s. Escalated to: %s", trigger.Name, details, trigger.EscalationTarget),
				Type:    "text",
				Targets: []broadcastModel.BroadcastTarget{{RoleName: &roleName}},
			}
			broadcastUsecase.BroadCastMessage(broadcast, systemUser)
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
