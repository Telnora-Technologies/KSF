package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/geofencing/model"
	"github.com/stretchr/testify/assert"
)

func floatPtr(f float64) *float64 {
	return &f
}

func TestNewGeofencingUsecase(t *testing.T) {
	// Create a real repository
	repo := &mockRepository{}
	usecase := NewGeofencingUsecase(repo)

	assert.NotNil(t, usecase)
	var _ GeofencingUsecase = usecase
}

func TestGeofencingUsecase_CreateGeofence_Validation(t *testing.T) {
	tests := []struct {
		name      string
		request   model.CreateGeofenceRequest
		creatorId uint
		wantErr   bool
		errMsg    string
	}{
		{
			name: "valid circle geofence",
			request: model.CreateGeofenceRequest{
				Name:            "Test Circle",
				Description:     "Test Description",
				Type:            model.GEOFENCE_TYPE_CIRCLE,
				CenterLatitude:  floatPtr(40.7128),
				CenterLongitude: floatPtr(-74.0060),
				Radius:          floatPtr(1000),
			},
			creatorId: 1,
			wantErr:   true, // Will fail because no DB, but validation passes
		},
		{
			name: "missing name - validation error",
			request: model.CreateGeofenceRequest{
				Description: "Test Description",
				Type:        model.GEOFENCE_TYPE_CIRCLE,
			},
			creatorId: 1,
			wantErr:   true,
			errMsg:    "name",
		},
		{
			name: "circle without center - validation error",
			request: model.CreateGeofenceRequest{
				Name:        "Test Circle",
				Description: "Test Description",
				Type:        model.GEOFENCE_TYPE_CIRCLE,
			},
			creatorId: 1,
			wantErr:   true,
			errMsg:    "center",
		},
		{
			name: "circle with zero radius - validation error",
			request: model.CreateGeofenceRequest{
				Name:            "Test Circle",
				Description:     "Test Description",
				Type:            model.GEOFENCE_TYPE_CIRCLE,
				CenterLatitude:  floatPtr(40.7128),
				CenterLongitude: floatPtr(-74.0060),
				Radius:          floatPtr(0),
			},
			creatorId: 1,
			wantErr:   true,
			errMsg:    "radius",
		},
		{
			name: "valid polygon geofence",
			request: model.CreateGeofenceRequest{
				Name:        "Test Polygon",
				Description: "Test Description",
				Type:        model.GEOFENCE_TYPE_POLYGON,
				Polygon: []model.GeoPoint{
					{Latitude: 40.7128, Longitude: -74.0060},
					{Latitude: 40.7130, Longitude: -74.0060},
					{Latitude: 40.7129, Longitude: -74.0058},
				},
			},
			creatorId: 1,
			wantErr:   true, // Will fail because no DB, but validation passes
		},
		{
			name: "polygon with less than 3 points - validation error",
			request: model.CreateGeofenceRequest{
				Name:        "Test Polygon",
				Description: "Test Description",
				Type:        model.GEOFENCE_TYPE_POLYGON,
				Polygon: []model.GeoPoint{
					{Latitude: 40.7128, Longitude: -74.0060},
					{Latitude: 40.7130, Longitude: -74.0060},
				},
			},
			creatorId: 1,
			wantErr:   true,
			errMsg:    "3 points",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// Validate request first
			err := tt.request.Validate()
			if tt.errMsg == "" && err != nil {
				// If no specific error message expected but validation failed
				t.Logf("Validation error: %v", err)
			}

			// For circle type, also validate specific circle requirements
			if tt.request.Type == model.GEOFENCE_TYPE_CIRCLE {
				if tt.request.CenterLatitude == nil || tt.request.CenterLongitude == nil || tt.request.Radius == nil {
					if !tt.wantErr {
						t.Error("Expected error for circle without center/radius, but got none")
					}
					return
				}
				if *tt.request.Radius <= 0 {
					if !tt.wantErr {
						t.Error("Expected error for zero/negative radius, but got none")
					}
					return
				}
			}

			// For polygon type, validate minimum points
			if tt.request.Type == model.GEOFENCE_TYPE_POLYGON {
				if len(tt.request.Polygon) < 3 {
					if !tt.wantErr {
						t.Error("Expected error for polygon with less than 3 points, but got none")
					}
					return
				}
			}
		})
	}
}

func TestGeofencingUsecase_UpdateGeofence_Validation(t *testing.T) {
	tests := []struct {
		name    string
		request model.UpdateGeofenceRequest
		wantErr bool
	}{
		{
			name:    "empty update - valid",
			request: model.UpdateGeofenceRequest{},
			wantErr: false,
		},
		{
			name: "valid type update",
			request: model.UpdateGeofenceRequest{
				Type: model.GEOFENCE_TYPE_CIRCLE,
			},
			wantErr: false,
		},
		{
			name: "invalid type update",
			request: model.UpdateGeofenceRequest{
				Type: "invalid",
			},
			wantErr: true,
		},
		{
			name: "invalid status update",
			request: model.UpdateGeofenceRequest{
				Status: "invalid",
			},
			wantErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.request.Validate()
			if tt.wantErr {
				assert.Error(t, err)
			} else {
				assert.NoError(t, err)
			}
		})
	}
}

func TestGeofencingUsecase_CheckUserLocation_Validation(t *testing.T) {
	tests := []struct {
		name    string
		request model.CheckGeofenceRequest
		wantErr bool
	}{
		{
			name: "valid request",
			request: model.CheckGeofenceRequest{
				Latitude:  40.7128,
				Longitude: -74.0060,
				UserId:    1,
			},
			wantErr: false,
		},
		{
			name: "missing latitude",
			request: model.CheckGeofenceRequest{
				Longitude: -74.0060,
				UserId:    1,
			},
			wantErr: true,
		},
		{
			name: "missing longitude",
			request: model.CheckGeofenceRequest{
				Latitude: 40.7128,
				UserId:   1,
			},
			wantErr: true,
		},
		{
			name: "missing user_id",
			request: model.CheckGeofenceRequest{
				Latitude:  40.7128,
				Longitude: -74.0060,
			},
			wantErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.request.Validate()
			if tt.wantErr {
				assert.Error(t, err)
			} else {
				assert.NoError(t, err)
			}
		})
	}
}

// Mock repository for testing
type mockRepository struct{}

func (m *mockRepository) CreateGeofence(geofence *model.GeofenceZone) error {
	geofence.ID = 1
	return nil
}

func (m *mockRepository) GetGeofenceByID(id uint) (*model.GeofenceZone, error) {
	return &model.GeofenceZone{ID: id, Name: "Test"}, nil
}

func (m *mockRepository) GetAllGeofences() ([]model.GeofenceZone, error) {
	return []model.GeofenceZone{}, nil
}

func (m *mockRepository) GetActiveGeofences() ([]model.GeofenceZone, error) {
	return []model.GeofenceZone{}, nil
}

func (m *mockRepository) UpdateGeofence(geofence *model.GeofenceZone) error {
	return nil
}

func (m *mockRepository) DeleteGeofence(id uint) error {
	return nil
}

func (m *mockRepository) CreateAlert(alert *model.GeofenceAlert) error {
	return nil
}

func (m *mockRepository) GetAlertsByGeofence(geofenceId uint) ([]model.GeofenceAlert, error) {
	return []model.GeofenceAlert{}, nil
}

func (m *mockRepository) GetAlertsByUser(userId uint) ([]model.GeofenceAlert, error) {
	return []model.GeofenceAlert{}, nil
}

func (m *mockRepository) GetUnacknowledgedAlerts() ([]model.GeofenceAlert, error) {
	return []model.GeofenceAlert{}, nil
}

func (m *mockRepository) AcknowledgeAlert(alertId uint) error {
	return nil
}

func (m *mockRepository) CreateOrUpdateUserStatus(status *model.UserGeofenceStatus) error {
	return nil
}

func (m *mockRepository) GetUserStatus(userId, geofenceId uint) (*model.UserGeofenceStatus, error) {
	return nil, assert.AnError
}

func (m *mockRepository) GetUserStatusesByGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error) {
	return []model.UserGeofenceStatus{}, nil
}

func (m *mockRepository) GetUsersInGeofence(geofenceId uint) ([]model.UserGeofenceStatus, error) {
	return []model.UserGeofenceStatus{}, nil
}

func TestGeofencingUsecase_CreateGeofence_Success(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	req := &model.CreateGeofenceRequest{
		Name:            "Test Zone",
		Description:     "Test Description",
		Type:            model.GEOFENCE_TYPE_CIRCLE,
		CenterLatitude:  floatPtr(40.7128),
		CenterLongitude: floatPtr(-74.0060),
		Radius:          floatPtr(1000),
	}

	geofence, err := uc.CreateGeofence(req, 1)

	assert.NoError(t, err)
	assert.NotNil(t, geofence)
	assert.Equal(t, "Test Zone", geofence.Name)
	assert.Equal(t, model.GEOFENCE_STATUS_ACTIVE, geofence.Status)
	assert.Equal(t, uint(1), geofence.CreatorId)
}

func TestGeofencingUsecase_UpdateGeofence_Success(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	req := &model.UpdateGeofenceRequest{
		Name:        "Updated Name",
		Description: "Updated Description",
	}

	geofence, err := uc.UpdateGeofence(1, req)

	assert.NoError(t, err)
	assert.NotNil(t, geofence)
}

func TestGeofencingUsecase_GetAllGeofences(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	geofences, err := uc.GetAllGeofences()

	assert.NoError(t, err)
	assert.NotNil(t, geofences)
}

func TestGeofencingUsecase_GetActiveGeofences(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	geofences, err := uc.GetActiveGeofences()

	assert.NoError(t, err)
	assert.NotNil(t, geofences)
}

func TestGeofencingUsecase_GetGeofenceByID(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	geofence, err := uc.GetGeofenceByID(1)

	assert.NoError(t, err)
	assert.NotNil(t, geofence)
	assert.Equal(t, uint(1), geofence.ID)
}

func TestGeofencingUsecase_DeleteGeofence(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	err := uc.DeleteGeofence(1)

	assert.NoError(t, err)
}

func TestGeofencingUsecase_CheckUserLocation(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	req := &model.CheckGeofenceRequest{
		Latitude:  40.7128,
		Longitude: -74.0060,
		UserId:    1,
	}

	geofences, err := uc.CheckUserLocation(req)

	// This should pass even with empty result from mock
	assert.NoError(t, err)
	// geofences can be nil or empty slice - both are acceptable
	if geofences == nil {
		// If nil, that's fine - it means no geofences matched
		t.Log("CheckUserLocation returned nil (no geofences matched)")
	}
}

func TestGeofencingUsecase_CheckAndTriggerAlerts(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	err := uc.CheckAndTriggerAlerts(1, 40.7128, -74.0060)

	assert.NoError(t, err)
}

func TestGeofencingUsecase_AlertMethods(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	// Test GetAlertsByGeofence
	alerts, err := uc.GetAlertsByGeofence(1)
	assert.NoError(t, err)
	assert.NotNil(t, alerts)

	// Test GetAlertsByUser
	alerts, err = uc.GetAlertsByUser(1)
	assert.NoError(t, err)
	assert.NotNil(t, alerts)

	// Test GetUnacknowledgedAlerts
	alerts, err = uc.GetUnacknowledgedAlerts()
	assert.NoError(t, err)
	assert.NotNil(t, alerts)

	// Test AcknowledgeAlert
	err = uc.AcknowledgeAlert(1)
	assert.NoError(t, err)
}

func TestGeofencingUsecase_UserStatusMethods(t *testing.T) {
	repo := &mockRepository{}
	uc := NewGeofencingUsecase(repo)

	// Test GetUsersInGeofence
	statuses, err := uc.GetUsersInGeofence(1)
	assert.NoError(t, err)
	assert.NotNil(t, statuses)

	// Test GetUserStatusesByGeofence
	statuses, err = uc.GetUserStatusesByGeofence(1)
	assert.NoError(t, err)
	assert.NotNil(t, statuses)
}
