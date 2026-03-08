package repository

import (
	"fmt"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/geofencing/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type GeofencingRepository interface {
	CreateGeofence(geofence *model.GeofenceZone) error
	GetGeofenceByID(id uint) (*model.GeofenceZone, error)
	GetAllGeofences() ([]model.GeofenceZone, error)
	GetActiveGeofences() ([]model.GeofenceZone, error)
	UpdateGeofence(geofence *model.GeofenceZone) error
	DeleteGeofence(id uint) error

	// Alert methods
	CreateAlert(alert *model.GeofenceAlert) error
	GetAlertsByGeofence(geofenceId uint) ([]model.GeofenceAlert, error)
	GetAlertsByUser(userId uint) ([]model.GeofenceAlert, error)
	GetUnacknowledgedAlerts() ([]model.GeofenceAlert, error)
	AcknowledgeAlert(alertId uint) error

	// User status methods
	CreateOrUpdateUserStatus(status *model.UserGeofenceStatus) error
	GetUserStatus(userId, geofenceId uint) (*model.UserGeofenceStatus, error)
	GetUserStatusesByGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error)
	GetUsersInGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error)
}

type geofencingRepository struct {
	db *gorm.DB
}

func NewGeofencingRepository() GeofencingRepository {
	return &geofencingRepository{
		db: database.GetDB(),
	}
}

// Geofence methods

func (r *geofencingRepository) CreateGeofence(geofence *model.GeofenceZone) error {
	if err := r.db.Create(geofence).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

func (r *geofencingRepository) GetGeofenceByID(id uint) (*model.GeofenceZone, error) {
	var geofence model.GeofenceZone
	if err := r.db.Preload("Creator").First(&geofence, id).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return &geofence, nil
}

func (r *geofencingRepository) GetAllGeofences() ([]model.GeofenceZone, error) {
	var geofences []model.GeofenceZone
	if err := r.db.Preload("Creator").Find(&geofences).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return geofences, nil
}

func (r *geofencingRepository) GetActiveGeofences() ([]model.GeofenceZone, error) {
	var geofences []model.GeofenceZone
	if err := r.db.Preload("Creator").Where("status = ?", model.GEOFENCE_STATUS_ACTIVE).Find(&geofences).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return geofences, nil
}

func (r *geofencingRepository) UpdateGeofence(geofence *model.GeofenceZone) error {
	if err := r.db.Save(geofence).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

func (r *geofencingRepository) DeleteGeofence(id uint) error {
	if err := r.db.Delete(&model.GeofenceZone{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// Alert methods

func (r *geofencingRepository) CreateAlert(alert *model.GeofenceAlert) error {
	if err := r.db.Create(alert).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

func (r *geofencingRepository) GetAlertsByGeofence(geofenceId uint) ([]model.GeofenceAlert, error) {
	var alerts []model.GeofenceAlert
	if err := r.db.Preload("Geofence").Preload("User").
		Where("geofence_id = ?", geofenceId).
		Order("created_at DESC").
		Find(&alerts).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return alerts, nil
}

func (r *geofencingRepository) GetAlertsByUser(userId uint) ([]model.GeofenceAlert, error) {
	var alerts []model.GeofenceAlert
	if err := r.db.Preload("Geofence").Preload("User").
		Where("user_id = ?", userId).
		Order("created_at DESC").
		Find(&alerts).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return alerts, nil
}

func (r *geofencingRepository) GetUnacknowledgedAlerts() ([]model.GeofenceAlert, error) {
	var alerts []model.GeofenceAlert
	if err := r.db.Preload("Geofence").Preload("User").
		Where("is_acknowledged = ?", false).
		Order("created_at DESC").
		Find(&alerts).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return alerts, nil
}

func (r *geofencingRepository) AcknowledgeAlert(alertId uint) error {
	if err := r.db.Model(&model.GeofenceAlert{}).
		Where("id = ?", alertId).
		Update("is_acknowledged", true).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// User status methods

func (r *geofencingRepository) CreateOrUpdateUserStatus(status *model.UserGeofenceStatus) error {
	// Use Clauses with OnConflict to handle upsert
	if err := r.db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "user_id"}, {Name: "geofence_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"is_inside", "entry_time", "exit_time", "updated_at"}),
	}).Create(status).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

func (r *geofencingRepository) GetUserStatus(userId, geofenceId uint) (*model.UserGeofenceStatus, error) {
	var status model.UserGeofenceStatus
	if err := r.db.Preload("User").Preload("Geofence").
		Where("user_id = ? AND geofence_id = ?", userId, geofenceId).
		First(&status).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return nil, fmt.Errorf("status not found")
		}
		return nil, exception.HandleDBError(err)
	}
	return &status, nil
}

func (r *geofencingRepository) GetUserStatusesByGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error) {
	var statuses []model.UserGeofenceStatus
	if err := r.db.Preload("User").Preload("Geofence").
		Where("geofence_id = ?", geofenceId).
		Find(&statuses).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return statuses, nil
}

func (r *geofencingRepository) GetUsersInGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error) {
	var statuses []model.UserGeofenceStatus
	if err := r.db.Preload("User").Preload("Geofence").
		Where("geofence_id = ? AND is_inside = ?", geofenceId, true).
		Find(&statuses).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return statuses, nil
}
