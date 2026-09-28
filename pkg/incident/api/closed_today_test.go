package api

// G-closed-today: GetClosedTodayIncidents used to embed model.Incident
// anonymously in its response struct, which Go's JSON encoder flattens onto
// the response with no "incident" key at all - every one of its 3 real
// frontend consumers (the closed-today list, its incident-detail link, and
// the analytics preview) expects the nested {incident, response_duration}
// shape and crashed reading undefined.incident on every real row. Proves the
// actual HTTP response body now nests correctly, not just that the handler
// runs without error.

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/incident/model"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupClosedTodayTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &model.Incident{}))
	database.SetTestDB(db)
	return db
}

func TestGetClosedTodayIncidents_ResponseNestsUnderIncidentKey(t *testing.T) {
	db := setupClosedTodayTestDB(t)

	user := userModel.Users{Firstname: "Z", Lastname: "QRF", UserName: "zqrf", Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&user).Error)

	now := time.Now()
	inc := model.Incident{
		IncidentCode: "INC-CLOSED-TODAY-TEST",
		Type:         "Security Breach",
		AssignedTo:   user.ID,
		Status:       "Closed",
		TimeResolved: &now,
		CreatorId:    user.ID,
	}
	require.NoError(t, db.Create(&inc).Error)

	r := httptest.NewRequest(http.MethodGet, "/qrf/incidents/closed-today", nil)
	r = req.WithLoggedInUserForTest(r, user)
	w := httptest.NewRecorder()

	GetClosedTodayIncidents(w, r)

	var envelope struct {
		Success bool `json:"success"`
		Data    []struct {
			Incident struct {
				ID           int    `json:"id"`
				IncidentCode string `json:"incident_code"`
			} `json:"incident"`
			ResponseDuration string `json:"response_duration"`
		} `json:"data"`
	}
	require.NoError(t, json.NewDecoder(w.Body).Decode(&envelope))
	require.True(t, envelope.Success)
	require.Len(t, envelope.Data, 1, "the seeded incident, closed today and assigned to this user, must come back")
	require.Equal(t, inc.ID, envelope.Data[0].Incident.ID, "the incident's own fields must sit under a real \"incident\" key, not be flattened onto the row")
	require.Equal(t, "INC-CLOSED-TODAY-TEST", envelope.Data[0].Incident.IncidentCode)
}
