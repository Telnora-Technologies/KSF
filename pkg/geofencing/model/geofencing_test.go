package model

import (
	"testing"
	"time"

	"github.com/ksf-service/utils/geo"
	"github.com/stretchr/testify/assert"
)

func TestGeoPolygon_Scan_Value(t *testing.T) {
	tests := []struct {
		name    string
		polygon GeoPolygon
		wantErr bool
	}{
		{
			name: "valid polygon with 3 points",
			polygon: GeoPolygon{
				{Latitude: 40.7128, Longitude: -74.0060},
				{Latitude: 40.7129, Longitude: -74.0061},
				{Latitude: 40.7130, Longitude: -74.0062},
			},
			wantErr: false,
		},
		{
			name:    "empty polygon",
			polygon: GeoPolygon{},
			wantErr: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// Test Value (marshal)
			value, err := tt.polygon.Value()
			if tt.wantErr {
				assert.Error(t, err)
				return
			}
			assert.NoError(t, err)
			assert.NotNil(t, value)

			// Test Scan (unmarshal)
			var scanned GeoPolygon
			err = scanned.Scan(value)
			assert.NoError(t, err)
			assert.Equal(t, tt.polygon, scanned)
		})
	}
}

func TestGeoPolygon_Scan_InvalidData(t *testing.T) {
	var g GeoPolygon
	err := g.Scan("invalid data")
	assert.Error(t, err)
}

func TestCreateGeofenceRequest_Validate(t *testing.T) {
	tests := []struct {
		name    string
		req     CreateGeofenceRequest
		wantErr bool
	}{
		{
			name: "valid circle request",
			req: CreateGeofenceRequest{
				Name:        "Test Zone",
				Description: "Test Description",
				Type:        GEOFENCE_TYPE_CIRCLE,
			},
			wantErr: false,
		},
		{
			name: "valid polygon request",
			req: CreateGeofenceRequest{
				Name:        "Test Zone",
				Description: "Test Description",
				Type:        GEOFENCE_TYPE_POLYGON,
			},
			wantErr: false,
		},
		{
			name: "missing name",
			req: CreateGeofenceRequest{
				Description: "Test Description",
				Type:        GEOFENCE_TYPE_CIRCLE,
			},
			wantErr: true,
		},
		{
			name: "missing description",
			req: CreateGeofenceRequest{
				Name: "Test Zone",
				Type: GEOFENCE_TYPE_CIRCLE,
			},
			wantErr: true,
		},
		{
			name: "missing type",
			req: CreateGeofenceRequest{
				Name:        "Test Zone",
				Description: "Test Description",
			},
			wantErr: true,
		},
		{
			name: "invalid type",
			req: CreateGeofenceRequest{
				Name:        "Test Zone",
				Description: "Test Description",
				Type:        "invalid_type",
			},
			wantErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.req.Validate()
			if tt.wantErr {
				assert.Error(t, err)
			} else {
				assert.NoError(t, err)
			}
		})
	}
}

func TestUpdateGeofenceRequest_Validate(t *testing.T) {
	tests := []struct {
		name    string
		req     UpdateGeofenceRequest
		wantErr bool
	}{
		{
			name:    "empty request is valid",
			req:     UpdateGeofenceRequest{},
			wantErr: false,
		},
		{
			name: "valid circle update",
			req: UpdateGeofenceRequest{
				Type: GEOFENCE_TYPE_CIRCLE,
			},
			wantErr: false,
		},
		{
			name: "invalid type",
			req: UpdateGeofenceRequest{
				Type: "invalid",
			},
			wantErr: true,
		},
		{
			name: "invalid status",
			req: UpdateGeofenceRequest{
				Status: "invalid",
			},
			wantErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.req.Validate()
			if tt.wantErr {
				assert.Error(t, err)
			} else {
				assert.NoError(t, err)
			}
		})
	}
}

func TestCheckGeofenceRequest_Validate(t *testing.T) {
	tests := []struct {
		name    string
		req     CheckGeofenceRequest
		wantErr bool
	}{
		{
			name: "valid request",
			req: CheckGeofenceRequest{
				Latitude:  40.7128,
				Longitude: -74.0060,
				UserId:    1,
			},
			wantErr: false,
		},
		{
			name: "missing latitude",
			req: CheckGeofenceRequest{
				Longitude: -74.0060,
				UserId:    1,
			},
			wantErr: true,
		},
		{
			name: "missing longitude",
			req: CheckGeofenceRequest{
				Latitude: 40.7128,
				UserId:   1,
			},
			wantErr: true,
		},
		{
			name: "missing user_id",
			req: CheckGeofenceRequest{
				Latitude:  40.7128,
				Longitude: -74.0060,
			},
			wantErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.req.Validate()
			if tt.wantErr {
				assert.Error(t, err)
			} else {
				assert.NoError(t, err)
			}
		})
	}
}

func TestGeofenceZone_IsPointInCircle(t *testing.T) {
	tests := []struct {
		name     string
		geofence GeofenceZone
		lat      float64
		lon      float64
		want     bool
	}{
		{
			name: "point inside circle",
			geofence: GeofenceZone{
				Type:            GEOFENCE_TYPE_CIRCLE,
				CenterLatitude:  floatPtr(40.7128),
				CenterLongitude: floatPtr(-74.0060),
				Radius:          floatPtr(1000), // 1km radius
			},
			lat:  40.7130,
			lon:  -74.0060,
			want: true,
		},
		{
			name: "point outside circle",
			geofence: GeofenceZone{
				Type:            GEOFENCE_TYPE_CIRCLE,
				CenterLatitude:  floatPtr(40.7128),
				CenterLongitude: floatPtr(-74.0060),
				Radius:          floatPtr(100), // 100m radius
			},
			lat:  40.7200,
			lon:  -74.0000,
			want: false,
		},
		{
			name: "not a circle type",
			geofence: GeofenceZone{
				Type: GEOFENCE_TYPE_POLYGON,
			},
			lat:  40.7128,
			lon:  -74.0060,
			want: false,
		},
		{
			name: "missing center coordinates",
			geofence: GeofenceZone{
				Type:   GEOFENCE_TYPE_CIRCLE,
				Radius: floatPtr(1000),
			},
			lat:  40.7128,
			lon:  -74.0060,
			want: false,
		},
		{
			name: "missing radius",
			geofence: GeofenceZone{
				Type:            GEOFENCE_TYPE_CIRCLE,
				CenterLatitude:  floatPtr(40.7128),
				CenterLongitude: floatPtr(-74.0060),
			},
			lat:  40.7128,
			lon:  -74.0060,
			want: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := tt.geofence.IsPointInCircle(tt.lat, tt.lon)
			assert.Equal(t, tt.want, got)
		})
	}
}

func TestGeofenceZone_IsPointInPolygon(t *testing.T) {
	// Simple triangle polygon
	triangle := GeoPolygon{
		{Latitude: 40.7128, Longitude: -74.0060}, // bottom-left
		{Latitude: 40.7130, Longitude: -74.0060}, // top-left
		{Latitude: 40.7129, Longitude: -74.0058}, // right
	}

	tests := []struct {
		name     string
		geofence GeofenceZone
		lat      float64
		lon      float64
		want     bool
	}{
		{
			name: "point inside triangle",
			geofence: GeofenceZone{
				Type:    GEOFENCE_TYPE_POLYGON,
				Polygon: triangle,
			},
			lat:  40.7129,
			lon:  -74.0059,
			want: true,
		},
		{
			name: "point outside triangle",
			geofence: GeofenceZone{
				Type:    GEOFENCE_TYPE_POLYGON,
				Polygon: triangle,
			},
			lat:  40.7100,
			lon:  -74.0100,
			want: false,
		},
		{
			name: "not a polygon type",
			geofence: GeofenceZone{
				Type:    GEOFENCE_TYPE_CIRCLE,
				Polygon: triangle,
			},
			lat:  40.7129,
			lon:  -74.0059,
			want: false,
		},
		{
			name: "polygon with less than 3 points",
			geofence: GeofenceZone{
				Type: GEOFENCE_TYPE_POLYGON,
				Polygon: GeoPolygon{
					{Latitude: 40.7128, Longitude: -74.0060},
					{Latitude: 40.7130, Longitude: -74.0060},
				},
			},
			lat:  40.7129,
			lon:  -74.0059,
			want: false,
		},
		{
			name: "empty polygon",
			geofence: GeofenceZone{
				Type:    GEOFENCE_TYPE_POLYGON,
				Polygon: GeoPolygon{},
			},
			lat:  40.7129,
			lon:  -74.0059,
			want: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := tt.geofence.IsPointInPolygon(tt.lat, tt.lon)
			assert.Equal(t, tt.want, got)
		})
	}
}

func TestGeofenceZone_IsPointInside(t *testing.T) {
	tests := []struct {
		name     string
		geofence GeofenceZone
		lat      float64
		lon      float64
		want     bool
	}{
		{
			name: "inactive geofence - should return false",
			geofence: GeofenceZone{
				Type:            GEOFENCE_TYPE_CIRCLE,
				Status:          GEOFENCE_STATUS_INACTIVE,
				CenterLatitude:  floatPtr(40.7128),
				CenterLongitude: floatPtr(-74.0060),
				Radius:          floatPtr(1000),
			},
			lat:  40.7128,
			lon:  -74.0060,
			want: false,
		},
		{
			name: "active circle - point inside",
			geofence: GeofenceZone{
				Type:            GEOFENCE_TYPE_CIRCLE,
				Status:          GEOFENCE_STATUS_ACTIVE,
				CenterLatitude:  floatPtr(40.7128),
				CenterLongitude: floatPtr(-74.0060),
				Radius:          floatPtr(1000),
			},
			lat:  40.7128,
			lon:  -74.0060,
			want: true,
		},
		{
			name: "unsupported geofence type",
			geofence: GeofenceZone{
				Type:   "unsupported",
				Status: GEOFENCE_STATUS_ACTIVE,
			},
			lat:  40.7128,
			lon:  -74.0060,
			want: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := tt.geofence.IsPointInside(tt.lat, tt.lon)
			assert.Equal(t, tt.want, got)
		})
	}
}

func TestHaversineDistance(t *testing.T) {
	tests := []struct {
		name     string
		lat1     float64
		lon1     float64
		lat2     float64
		lon2     float64
		expected float64
		delta    float64
	}{
		{
			name:     "same point",
			lat1:     40.7128,
			lon1:     -74.0060,
			lat2:     40.7128,
			lon2:     -74.0060,
			expected: 0,
			delta:    1,
		},
		{
			name:     "New York to Los Angeles (approx 3935 km)",
			lat1:     40.7128, // NYC
			lon1:     -74.0060,
			lat2:     34.0522, // LA
			lon2:     -118.2437,
			expected: 3935000, // ~3935 km in meters
			delta:    10000,   // 10km tolerance
		},
		{
			name:     "1 degree latitude difference (approx 111 km)",
			lat1:     40.0,
			lon1:     -74.0,
			lat2:     41.0,
			lon2:     -74.0,
			expected: 111195, // ~111 km in meters
			delta:    1000,   // 1km tolerance
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			distance := geo.HaversineMeters(tt.lat1, tt.lon1, tt.lat2, tt.lon2)
			assert.InDelta(t, tt.expected, distance, tt.delta)
		})
	}
}

func TestGeofenceAlert_Struct(t *testing.T) {
	now := time.Now()
	alert := GeofenceAlert{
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
	assert.Equal(t, 40.7128, alert.Latitude)
	assert.Equal(t, -74.0060, alert.Longitude)
	assert.False(t, alert.IsAcknowledged)
}

func TestUserGeofenceStatus_Struct(t *testing.T) {
	now := time.Now()
	entryTime := now
	status := UserGeofenceStatus{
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
	assert.NotNil(t, status.EntryTime)
}

func TestGeofenceZone_Struct(t *testing.T) {
	now := time.Now()
	centerLat := 40.7128
	centerLon := -74.0060
	radius := 1000.0

	zone := GeofenceZone{
		ID:              1,
		CreatedAt:       now,
		UpdatedAt:       now,
		Name:            "Test Zone",
		Description:     "Test Description",
		Type:            GEOFENCE_TYPE_CIRCLE,
		Status:          GEOFENCE_STATUS_ACTIVE,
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
	assert.Equal(t, "Test Description", zone.Description)
	assert.Equal(t, GEOFENCE_TYPE_CIRCLE, zone.Type)
	assert.Equal(t, GEOFENCE_STATUS_ACTIVE, zone.Status)
	assert.Equal(t, uint(2), zone.CreatorId)
	assert.Equal(t, 40.7128, *zone.CenterLatitude)
	assert.Equal(t, -74.0060, *zone.CenterLongitude)
	assert.Equal(t, 1000.0, *zone.Radius)
	assert.Equal(t, "#FF0000", zone.Color)
	assert.True(t, zone.IsRestricted)
	assert.True(t, zone.AlertOnEntry)
	assert.False(t, zone.AlertOnExit)
	assert.Equal(t, "Test message", zone.NotificationMsg)
}

// Helper function
func floatPtr(f float64) *float64 {
	return &f
}
