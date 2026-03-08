package usecase

import (
	"fmt"
	"log"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/incident/model"
	ruleEngine "github.com/ksf-service/pkg/rule_engine/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm/clause"
)

// IncidentUseCase handles business logic
func ReportIncident(incident model.Incident, user userModel.Users) (model.Incident, error) {
	incident.Creator = &user
	db := database.GetDB()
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

	if incident.MediaURLs != "" {
		media := incident.MediaURLs
		incident.MediaURLs = ""
		go func() {
			log.Println("=============== uploading to s3 media in go routine ===========")
			//upload media to s3
			link, err := misc.UploadItemToS3([]byte(media), "image/jpeg", map[string]string{
				"path_prefix": "incident_media/",
			})
			if err != nil {
				fmt.Println("Error uploading media to S3:", err)
				return
			}
			fmt.Println("media uploaded successfully:", link)

			incident.MediaURLs = link
			save := db.Save(&incident)
			if save.Error != nil {
				fmt.Println("Error saving incident:", save.Error)
				return
			}
		}()
	}
	db.Save(&incident)

	// Trigger Rule Engine Processing asynchronously
	go ruleEngine.ProcessRules(incident)

	return incident, nil
}

func GetIncidents(user userModel.Users) ([]model.Incident, error) {
	db := database.GetDB()
	var role_ids []interface{}
	var incidents []model.Incident

	log.Println("========== no of role ids ===========", len(user.Units))
	for _, role := range user.Roles {
		role_ids = append(role_ids, role.ID)
	}
	err := db.Preload(clause.Associations).
		Where("assigned_to IN ? OR assigned_to = 0", role_ids).
		Find(&incidents).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return incidents, nil
}

// GetIncidentsByUserID returns incidents created by a specific user id
func GetIncidentsByUserID(userID uint) ([]model.Incident, error) {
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

func UpdateIncidentStatus(id uint, status string) error {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, id)
	if err.Error != nil {
		return exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return fmt.Errorf("invalid incident id found")
	}
	incident.Status = status
	err = db.Save(&incident)
	if err.Error != nil {
		exception.HandleDBError(err.Error)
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

func AcceptIncident(incidentID uint, userID uint) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}

	now := time.Now()
	incident.QRFStatus = "Accepted"
	incident.TimeAccepted = &now
	incident.AssignedBy = userID

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	return incident, nil
}

func MarkEnRoute(incidentID uint) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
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

func MarkOnScene(incidentID uint) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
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

func AddIncidentNote(incidentID uint, note string) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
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

func AttachMediaToIncident(incidentID uint, mediaBase64 string, mediaType string) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}

	go func() {
		log.Println("=============== uploading incident media to s3 ===========")
		contentType := "image/jpeg"
		if mediaType == "video" {
			contentType = "video/mp4"
		}
		link, err := misc.UploadItemToS3([]byte(mediaBase64), contentType, map[string]string{
			"path_prefix": "incident_media/",
		})
		if err != nil {
			fmt.Println("Error uploading media to S3:", err)
			return
		}
		fmt.Println("media uploaded successfully:", link)

		var dbInc model.Incident
		db.First(&dbInc, incidentID)
		if dbInc.MediaURLs != "" {
			dbInc.MediaURLs = dbInc.MediaURLs + "," + link
		} else {
			dbInc.MediaURLs = link
		}
		db.Save(&dbInc)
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

// GetIncidentsByUnitID returns incidents created by users in a specific unit
func GetIncidentsByUnitID(unitID uint) ([]model.Incident, error) {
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
func EscalateIncidentToAdmin(incidentID uint, escalatedBy uint) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}

	incident.Severity = "critical"
	incident.Notes = incident.Notes + "\n[ESCALATED TO ADMIN] " + time.Now().Format("2006-01-02 15:04:05")
	incident.AssignedBy = escalatedBy

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	return incident, nil
}

// ReassignIncidentToUnit reassigns an incident to a different unit
func ReassignIncidentToUnit(incidentID uint, newUnitID uint, reassignedBy uint) (model.Incident, error) {
	db := database.GetDB()
	var incident model.Incident
	err := db.First(&incident, incidentID)
	if err.Error != nil {
		return model.Incident{}, exception.HandleDBError(err.Error)
	}
	if err.RowsAffected == 0 {
		return model.Incident{}, fmt.Errorf("incident not found")
	}

	// Find the unit head of the new unit to assign the incident
	var unit struct {
		UnitHeadId *uint
	}
	unitErr := db.Table("units").Select("unit_head_id").Where("id = ?", newUnitID).First(&unit).Error
	if unitErr != nil {
		return model.Incident{}, fmt.Errorf("unit not found")
	}

	if unit.UnitHeadId != nil {
		incident.AssignedTo = *unit.UnitHeadId
	}
	incident.AssignedBy = reassignedBy
	incident.Notes = incident.Notes + "\n[REASSIGNED TO UNIT " + fmt.Sprintf("%d", newUnitID) + "] " + time.Now().Format("2006-01-02 15:04:05")

	saveErr := db.Save(&incident)
	if saveErr.Error != nil {
		return model.Incident{}, exception.HandleDBError(saveErr.Error)
	}
	return incident, nil
}
