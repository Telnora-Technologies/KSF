package usecase

import (
	"fmt"
	"log"
	"time"

	"github.com/ksf-service/config/database"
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

func CreateOperations(operation model.Operations) (model.Operations, error) {
	db := database.GetDB()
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

	return operation, nil
}
