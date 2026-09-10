package usecase

import (
	"fmt"
	"log"
	"time"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm/clause"
)

// OperationsUseCase handles business logic
func CreatOperationZone(zone model.OperationalZones) (zones model.OperationalZones, error error) {
	db := database.GetDB()
	err := db.Save(&zone).Error
	if err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(*zone.Creator, "operation_zone", "admin created a new operational zone: "+zone.Name)
	return zone, nil
}

func RestricUnrestrictZone(zoneId uint, restrict bool) (zones model.OperationalZones, error error) {
	db := database.GetDB()
	var zone model.OperationalZones
	if err := db.Preload(clause.Associations).First(&zone, zoneId).Error; err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}
	zone.IsRestricted = restrict
	err := db.Save(&zone).Error
	if err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}
	log.Println("zone creator", zone.Creator)
	userrepo.UpdateAuditLog(*zone.Creator, "operation_zone", "admin changed restriction status of operational zone: "+zone.Name)
	return zone, nil
}

func GetAllZones() ([]model.OperationalZones, error) {
	db := database.GetDB()
	var zones []model.OperationalZones
	err := db.Preload(clause.Associations).Find(&zones).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	return zones, nil
}

func UpdateOperationZone(zoneId uint, updates model.OperationalZones) (model.OperationalZones, error) {
	db := database.GetDB()
	var zone model.OperationalZones
	if err := db.Preload(clause.Associations).First(&zone, zoneId).Error; err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}

	zone.Name = updates.Name
	zone.Zone = updates.Zone
	zone.Address = updates.Address
	zone.Latitude = updates.Latitude
	zone.Longitude = updates.Longitude

	if err := db.Save(&zone).Error; err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(*zone.Creator, "operation_zone", "admin updated operational zone: "+zone.Name)
	return zone, nil
}

func DeleteOperationZone(zoneId uint) error {
	db := database.GetDB()
	var zone model.OperationalZones
	if err := db.First(&zone, zoneId).Error; err != nil {
		return exception.HandleDBError(err)
	}

	var count int64
	if err := db.Model(&model.Operations{}).Where("operational_zone_id = ?", zoneId).Count(&count).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if count > 0 {
		return fmt.Errorf("zone is assigned to %d operation(s)", count)
	}

	if err := db.Delete(&zone).Error; err != nil {
		return exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(*zone.Creator, "operation_zone", "admin deleted operational zone: "+zone.Name)
	return nil
}

func CreateOperations(operation model.Operations) (model.Operations, error) {
	db := database.GetDB()
	if operation.Status == "" {
		operation.Status = "active"
	}
	err := db.Save(&operation).Error
	if err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin created a new operation: "+operation.Name)
	return operation, nil
}

// create attach to user, get all zones and edit
func AttachOperationToUser(userId uint, operationId uint) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}

	us, err := userrepo.GetUserById(userId)
	if err != nil {
		return model.Operations{}, err
	}
	us.GetRoles()

	for _, role := range us.Roles {
		if role.Role.Name == userModel.ROLE_GIDEON {
			goto AttachOperation
		}
	}

	return model.Operations{}, fmt.Errorf("user is not a gideon")

AttachOperation:
	// Attach the operation to the user
	operation.GideonId = us.ID
	db.Save(&operation)
	userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin assigned operation: "+operation.Name+" to gideon: "+us.Firstname+" "+us.Lastname)
	//send email to gideon and in app notification
	return operation, nil
}

func GetAllOperations() ([]model.Operations, error) {
	db := database.GetDB()
	var operations []model.Operations
	err := db.Preload(clause.Associations).Find(&operations).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return operations, nil
}

func UpdateOperation(operationId uint, updates model.Operations) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}

	// validate zone exists
	var zone model.OperationalZones
	if err := db.First(&zone, updates.OperationalZoneId).Error; err != nil {
		return model.Operations{}, fmt.Errorf("invalid operational zone id")
	}

	operation.Name = updates.Name
	operation.Venue = updates.Venue
	operation.EventDate = updates.EventDate
	operation.OperationalZoneId = updates.OperationalZoneId
	operation.OperationalZone = &zone
	operation.Status = updates.Status

	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin updated operation: "+operation.Name)
	return operation, nil
}

func DeleteOperation(operationId uint) error {
	db := database.GetDB()
	var operation model.Operations
	if err := db.First(&operation, operationId).Error; err != nil {
		return exception.HandleDBError(err)
	}

	if err := db.Delete(&operation).Error; err != nil {
		return exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin deleted operation: "+operation.Name)
	return nil
}

func GetAllOperationsByGideon(gideonId uint) ([]model.Operations, error) {
	db := database.GetDB()
	var operations []model.Operations
	err := db.Where("gideon_id = ?", gideonId).Preload(clause.Associations).Find(&operations).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return operations, nil
}

func GetAllOperationsByGideonById(gideonId uint, operationId uint) (model.Operations, error) {
	db := database.GetDB()
	var operations = model.Operations{ID: operationId, GideonId: gideonId}
	err := db.Preload(clause.Associations).Find(&operations).Error
	if err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	//check the event data if its not passed the current date
	layout := "2006-01-02 15:04:05.000"

	parsedTime, err := time.Parse(layout, operations.EventDate)
	if err != nil {
		log.Println("Error parsing date:", err)
		return model.Operations{}, exception.HandleDBError(err)
	}

	// Get the current time
	now := time.Now()

	// Check if the given date is after today
	if !parsedTime.After(now) {
		log.Println("Event date is already expired", operations.EventDate)
		return model.Operations{}, fmt.Errorf("event date is already expired")
	}
	user, err := userrepo.GetUserById(gideonId)
	userrepo.UpdateAuditLog(user, "operation", "gideon viewed operation details: "+operations.Name)
	return operations, nil
}

func ArchiveOperation(operationId uint) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	operation.Status = model.OperationStatusArchived
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if operation.Creator != nil {
		userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin archived operation: "+operation.Name)
	}
	if operation.GideonId != 0 {
		opId := operation.ID
		notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
			"Operation archived", "Operation \""+operation.Name+"\" has been archived", "operation", &opId)
	}
	return operation, nil
}

// SearchOperations filters operations by any combination of name, venue, status,
// event-date range, and operational zone — only applied filters are used.
func SearchOperations(name, venue, status string, from, to *time.Time, zoneId *uint) ([]model.Operations, error) {
	db := database.GetDB().Preload(clause.Associations).Model(&model.Operations{})

	if name != "" {
		db = db.Where("name LIKE ?", "%"+name+"%")
	}
	if venue != "" {
		db = db.Where("venue LIKE ?", "%"+venue+"%")
	}
	if status != "" {
		db = db.Where("status = ?", status)
	}
	if zoneId != nil {
		db = db.Where("operational_zone_id = ?", *zoneId)
	}
	if from != nil {
		db = db.Where("event_date >= ?", from.Format("2006-01-02 15:04:05.000"))
	}
	if to != nil {
		db = db.Where("event_date <= ?", to.Format("2006-01-02 15:04:05.000"))
	}

	var operations []model.Operations
	if err := db.Find(&operations).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return operations, nil
}

func AddOperationSummary(operationId uint, summary map[string]interface{}, user userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	operation.EventSummary = summary
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(user, "operation", "admin added summary to operation: "+operation.Name)

	if operation.GideonId != 0 && operation.GideonId != user.ID {
		opId := operation.ID
		notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
			"Operation summary updated", "A summary was added to operation \""+operation.Name+"\"", "operation", &opId)
	}

	return operation, nil
}
