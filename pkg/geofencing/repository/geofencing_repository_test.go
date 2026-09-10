package repository

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/geofencing/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
)

func TestNewGeofencingRepository(t *testing.T) {
	// Since we can't easily mock database.GetDB() in a unit test,
	// we'll verify the function signature and basic behavior
	repo := NewGeofencingRepository()
	assert.NotNil(t, repo)

	// Verify it implements the interface
	var _ GeofencingRepository = repo
}

func TestGeofenceZone_Model(t *testing.T) {
	now := time.Now()
	centerLat := 40.7128
	centerLon := -74.0060
	radius := 1000.0

	zone := model.GeofenceZone{
		ID:              1,
		CreatedAt:       now,
		UpdatedAt:       now,
		Name:            "Test Zone",
		Description:     "Test Description",
		Type:            model.GEOFENCE_TYPE_CIRCLE,
		Status:          model.GEOFENCE_STATUS_ACTIVE,
		CreatorId:       2,
		CenterLatitude:  &centerLat,
		CenterLongitude: &centerLon,
		Radius:          &radius,
		Color:           "#FF0000",
		IsRestricted:    true,
		AlertOnEntry:    true,
		AlertOnExit:     false,
		NotificationMsg: "Test message",
	}

	assert.Equal(t, uint(1), zone.ID)
	assert.Equal(t, "Test Zone", zone.Name)
	assert.Equal(t, model.GEOFENCE_TYPE_CIRCLE, zone.Type)
	assert.Equal(t, model.GEOFENCE_STATUS_ACTIVE, zone.Status)
}

func TestGeofenceAlert_Model(t *testing.T) {
	now := time.Now()
	alert := model.GeofenceAlert{
		ID:             1,
		CreatedAt:      now,
		UpdatedAt:      now,
		GeofenceId:     2,
		UserId:         3,
		EventType:      "entry",
		Latitude:       40.7128,
		Longitude:      -74.0060,
		IsAcknowledged: false,
	}

	assert.Equal(t, uint(1), alert.ID)
	assert.Equal(t, uint(2), alert.GeofenceId)
	assert.Equal(t, uint(3), alert.UserId)
	assert.Equal(t, "entry", alert.EventType)
	assert.False(t, alert.IsAcknowledged)
}

func TestUserGeofenceStatus_Model(t *testing.T) {
	now := time.Now()
	entryTime := now
	status := model.UserGeofenceStatus{
		ID:         1,
		CreatedAt:  now,
		UpdatedAt:  now,
		UserId:     2,
		GeofenceId: 3,
		IsInside:   true,
		EntryTime:  &entryTime,
	}

	assert.Equal(t, uint(1), status.ID)
	assert.Equal(t, uint(2), status.UserId)
	assert.Equal(t, uint(3), status.GeofenceId)
	assert.True(t, status.IsInside)
}

// Integration test helper - these would require a real database connection
// For now, we document the expected behavior

func TestGeofencingRepository_InterfaceMethods(t *testing.T) {
	// This test documents all the methods that should be implemented
	// Create a real implementation to verify the interface
	repo := NewGeofencingRepository()
	assert.NotNil(t, repo)

	// Verify the interface has all required methods by creating a function that accepts the interface
	type methodVerifier func(GeofencingRepository)
	_ = methodVerifier(func(r GeofencingRepository) {
		_ = r.CreateGeofence
		_ = r.GetGeofenceByID
		_ = r.GetAllGeofences
		_ = r.GetActiveGeofences
		_ = r.UpdateGeofence
		_ = r.DeleteGeofence
		_ = r.CreateAlert
		_ = r.GetAlertsByGeofence
		_ = r.GetAlertsByUser
		_ = r.GetUnacknowledgedAlerts
		_ = r.AcknowledgeAlert
		_ = r.CreateOrUpdateUserStatus
		_ = r.GetUserStatus
		_ = r.GetUserStatusesByGeofence
		_ = r.GetUsersInGeofence
	})
}

func TestGeofenceZone_WithCreator(t *testing.T) {
	now := time.Now()
	creator := &userModel.Users{
		ID:        1,
		Firstname: "John",
		Lastname:  "Doe",
		UserName:  "johndoe",
	}

	zone := model.GeofenceZone{
		ID:          1,
		CreatedAt:   now,
		UpdatedAt:   now,
		Name:        "Test Zone",
		Description: "Test Description",
		Type:        model.GEOFENCE_TYPE_CIRCLE,
		Status:      model.GEOFENCE_STATUS_ACTIVE,
		Creator:     creator,
		CreatorId:   1,
	}

	assert.NotNil(t, zone.Creator)
	assert.Equal(t, "John", zone.Creator.Firstname)
}

func TestGeofenceAlert_WithRelations(t *testing.T) {
	now := time.Now()
	user := &userModel.Users{
		ID:        1,
		Firstname: "Jane",
		Lastname:  "Smith",
	}

	geofence := &model.GeofenceZone{
		ID:   2,
		Name: "Test Zone",
	}

	alert := model.GeofenceAlert{
		ID:         1,
		CreatedAt:  now,
		UpdatedAt:  now,
		GeofenceId: 2,
		Geofence:   geofence,
		UserId:     1,
		User:       user,
		EventType:  "entry",
		Latitude:   40.7128,
		Longitude:  -74.0060,
	}

	assert.NotNil(t, alert.User)
	assert.NotNil(t, alert.Geofence)
	assert.Equal(t, "Jane", alert.User.Firstname)
	assert.Equal(t, "Test Zone", alert.Geofence.Name)
}

func TestUserGeofenceStatus_WithRelations(t *testing.T) {
	now := time.Now()
	user := &userModel.Users{
		ID:        1,
		Firstname: "Bob",
	}

	geofence := &model.GeofenceZone{
		ID:   2,
		Name: "Restricted Area",
	}

	status := model.UserGeofenceStatus{
		ID:         1,
		CreatedAt:  now,
		UpdatedAt:  now,
		UserId:     1,
		User:       user,
		GeofenceId: 2,
		Geofence:   geofence,
		IsInside:   true,
	}

	assert.NotNil(t, status.User)
	assert.NotNil(t, status.Geofence)
	assert.Equal(t, "Bob", status.User.Firstname)
	assert.Equal(t, "Restricted Area", status.Geofence.Name)
}

func TestGeofenceZone_PolygonType(t *testing.T) {
	polygon := model.GeoPolygon{
		{Latitude: 40.7128, Longitude: -74.0060},
		{Latitude: 40.7130, Longitude: -74.0060},
		{Latitude: 40.7129, Longitude: -74.0058},
	}

	zone := model.GeofenceZone{
		ID:          1,
		Name:        "Polygon Zone",
		Description: "Test Polygon",
		Type:        model.GEOFENCE_TYPE_POLYGON,
		Status:      model.GEOFENCE_STATUS_ACTIVE,
		CreatorId:   1,
		Polygon:     polygon,
	}

	assert.Equal(t, model.GEOFENCE_TYPE_POLYGON, zone.Type)
	assert.Len(t, zone.Polygon, 3)
}

func TestGeofenceStatus_Constants(t *testing.T) {
	assert.Equal(t, model.GeofenceStatus("active"), model.GEOFENCE_STATUS_ACTIVE)
	assert.Equal(t, model.GeofenceStatus("inactive"), model.GEOFENCE_STATUS_INACTIVE)
}

func TestGeofenceType_Constants(t *testing.T) {
	assert.Equal(t, model.GeofenceType("circle"), model.GEOFENCE_TYPE_CIRCLE)
	assert.Equal(t, model.GeofenceType("polygon"), model.GEOFENCE_TYPE_POLYGON)
}
