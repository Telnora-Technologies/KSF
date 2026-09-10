package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/pkg/geofencing/model"
	"github.com/ksf-service/pkg/geofencing/repository"
)

type GeofencingUsecase interface {
	CreateGeofence(req *model.CreateGeofenceRequest, creatorId uint) (*model.GeofenceZone, error)
	GetGeofenceByID(id uint) (*model.GeofenceZone, error)
	GetAllGeofences() ([]model.GeofenceZone, error)
	GetActiveGeofences() ([]model.GeofenceZone, error)
	UpdateGeofence(id uint, req *model.UpdateGeofenceRequest) (*model.GeofenceZone, error)
	DeleteGeofence(id uint) error

	// Geofence checking
	CheckUserLocation(req *model.CheckGeofenceRequest) ([]model.GeofenceZone, error)
	CheckAndTriggerAlerts(userId uint, lat, lon float64) error

	// Alert methods
	GetAlertsByGeofence(geofenceId uint) ([]model.GeofenceAlert, error)
	GetAlertsByUser(userId uint) ([]model.GeofenceAlert, error)
	GetUnacknowledgedAlerts() ([]model.GeofenceAlert, error)
	AcknowledgeAlert(alertId uint) error

	// User status methods
	GetUsersInGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error)
	GetUserStatusesByGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error)
}

type geofencingUsecase struct {
	repo repository.GeofencingRepository
}

func NewGeofencingUsecase(repo repository.GeofencingRepository) GeofencingUsecase {
	return &geofencingUsecase{
		repo: repo,
	}
}

// CreateGeofence creates a new geofence zone
func (u *geofencingUsecase) CreateGeofence(req *model.CreateGeofenceRequest, creatorId uint) (*model.GeofenceZone, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	// Validate based on type
	if req.Type == model.GEOFENCE_TYPE_CIRCLE {
		if req.CenterLatitude == nil || req.CenterLongitude == nil || req.Radius == nil {
			return nil, fmt.Errorf("circle geofence requires center coordinates and radius")
		}
		if *req.Radius <= 0 {
			return nil, fmt.Errorf("radius must be greater than 0")
		}
	} else if req.Type == model.GEOFENCE_TYPE_POLYGON {
		if len(req.Polygon) < 3 {
			return nil, fmt.Errorf("polygon geofence requires at least 3 points")
		}
	}

	geofence := &model.GeofenceZone{
		Name:            req.Name,
		Description:     req.Description,
		Type:            req.Type,
		Status:          model.GEOFENCE_STATUS_ACTIVE,
		CreatorId:       creatorId,
		CenterLatitude:  req.CenterLatitude,
		CenterLongitude: req.CenterLongitude,
		Radius:          req.Radius,
		Polygon:         req.Polygon,
		Color:           req.Color,
		IsRestricted:    req.IsRestricted,
		AlertOnEntry:    req.AlertOnEntry,
		AlertOnExit:     req.AlertOnExit,
		NotificationMsg: req.NotificationMsg,
	}

	if err := u.repo.CreateGeofence(geofence); err != nil {
		return nil, err
	}

	return geofence, nil
}

// GetGeofenceByID retrieves a geofence by ID
func (u *geofencingUsecase) GetGeofenceByID(id uint) (*model.GeofenceZone, error) {
	return u.repo.GetGeofenceByID(id)
}

// GetAllGeofences retrieves all geofences
func (u *geofencingUsecase) GetAllGeofences() ([]model.GeofenceZone, error) {
	return u.repo.GetAllGeofences()
}

// GetActiveGeofences retrieves all active geofences
func (u *geofencingUsecase) GetActiveGeofences() ([]model.GeofenceZone, error) {
	return u.repo.GetActiveGeofences()
}

// UpdateGeofence updates an existing geofence
func (u *geofencingUsecase) UpdateGeofence(id uint, req *model.UpdateGeofenceRequest) (*model.GeofenceZone, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	geofence, err := u.repo.GetGeofenceByID(id)
	if err != nil {
		return nil, err
	}

	// Update fields if provided
	if req.Name != "" {
		geofence.Name = req.Name
	}
	if req.Description != "" {
		geofence.Description = req.Description
	}
	if req.Status != "" {
		geofence.Status = req.Status
	}
	if req.Type != "" {
		geofence.Type = req.Type
	}
	if req.CenterLatitude != nil {
		geofence.CenterLatitude = req.CenterLatitude
	}
	if req.CenterLongitude != nil {
		geofence.CenterLongitude = req.CenterLongitude
	}
	if req.Radius != nil {
		geofence.Radius = req.Radius
	}
	if req.Polygon != nil {
		geofence.Polygon = req.Polygon
	}
	if req.Color != "" {
		geofence.Color = req.Color
	}
	if req.IsRestricted != nil {
		geofence.IsRestricted = *req.IsRestricted
	}
	if req.AlertOnEntry != nil {
		geofence.AlertOnEntry = *req.AlertOnEntry
	}
	if req.AlertOnExit != nil {
		geofence.AlertOnExit = *req.AlertOnExit
	}
	if req.NotificationMsg != "" {
		geofence.NotificationMsg = req.NotificationMsg
	}

	if err := u.repo.UpdateGeofence(geofence); err != nil {
		return nil, err
	}

	return geofence, nil
}

// DeleteGeofence deletes a geofence
func (u *geofencingUsecase) DeleteGeofence(id uint) error {
	return u.repo.DeleteGeofence(id)
}

// CheckUserLocation checks which geofences the user's location is within
func (u *geofencingUsecase) CheckUserLocation(req *model.CheckGeofenceRequest) ([]model.GeofenceZone, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}

	geofences, err := u.repo.GetActiveGeofences()
	if err != nil {
		return nil, err
	}

	var matchedGeofences []model.GeofenceZone

	for _, geofence := range geofences {
		if geofence.IsPointInside(req.Latitude, req.Longitude) {
			matchedGeofences = append(matchedGeofences, geofence)
		}
	}

	return matchedGeofences, nil
}

// CheckAndTriggerAlerts checks if a user has entered or exited any geofences and triggers alerts
func (u *geofencingUsecase) CheckAndTriggerAlerts(userId uint, lat, lon float64) error {
	geofences, err := u.repo.GetActiveGeofences()
	if err != nil {
		return err
	}

	for _, geofence := range geofences {
		isInside := geofence.IsPointInside(lat, lon)

		// Get or create user status
		status, err := u.repo.GetUserStatus(userId, geofence.ID)
		if err != nil {
			// Create new status
			now := time.Now()
			status = &model.UserGeofenceStatus{
				UserId:     userId,
				GeofenceId: geofence.ID,
				IsInside:   isInside,
			}

			if isInside {
				status.EntryTime = &now
				// Trigger entry alert
				if geofence.AlertOnEntry {
					alert := &model.GeofenceAlert{
						GeofenceId: geofence.ID,
						UserId:     userId,
						EventType:  "entry",
						Latitude:   lat,
						Longitude:  lon,
					}
					u.repo.CreateAlert(alert)
				}
			}

			u.repo.CreateOrUpdateUserStatus(status)
			continue
		}

		// Check if status changed
		if status.IsInside != isInside {
			now := time.Now()
			status.IsInside = isInside

			if isInside {
				// User entered geofence
				status.EntryTime = &now
				status.ExitTime = nil

				if geofence.AlertOnEntry {
					alert := &model.GeofenceAlert{
						GeofenceId: geofence.ID,
						UserId:     userId,
						EventType:  "entry",
						Latitude:   lat,
						Longitude:  lon,
					}
					u.repo.CreateAlert(alert)
				}
			} else {
				// User exited geofence
				status.ExitTime = &now

				if geofence.AlertOnExit {
					alert := &model.GeofenceAlert{
						GeofenceId: geofence.ID,
						UserId:     userId,
						EventType:  "exit",
						Latitude:   lat,
						Longitude:  lon,
					}
					u.repo.CreateAlert(alert)
				}
			}

			u.repo.CreateOrUpdateUserStatus(status)
		}
	}

	return nil
}

// Alert methods

func (u *geofencingUsecase) GetAlertsByGeofence(geofenceId uint) ([]model.GeofenceAlert, error) {
	return u.repo.GetAlertsByGeofence(geofenceId)
}

func (u *geofencingUsecase) GetAlertsByUser(userId uint) ([]model.GeofenceAlert, error) {
	return u.repo.GetAlertsByUser(userId)
}

func (u *geofencingUsecase) GetUnacknowledgedAlerts() ([]model.GeofenceAlert, error) {
	return u.repo.GetUnacknowledgedAlerts()
}

func (u *geofencingUsecase) AcknowledgeAlert(alertId uint) error {
	return u.repo.AcknowledgeAlert(alertId)
}

// User status methods

func (u *geofencingUsecase) GetUsersInGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error) {
	return u.repo.GetUsersInGeofence(geofenceId)
}

func (u *geofencingUsecase) GetUserStatusesByGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error) {
	return u.repo.GetUserStatusesByGeofence(geofenceId)
}
