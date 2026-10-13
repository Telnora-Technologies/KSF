package test

import (
	"fmt"
	"testing"
	"time"

	blacklistModel "github.com/ksf-service/pkg/blacklist/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/rule_engine/model"
	"github.com/ksf-service/pkg/rule_engine/usecase"
	shiftsModel "github.com/ksf-service/pkg/shifts/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func noiseDB(t *testing.T) *gorm.DB {
	db := setupTestDB()
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&shiftsModel.Shift{}, &userModel.LocationHistory{}, &incidentModel.IncidentLocation{}))
	return db
}

func logCount(db *gorm.DB, triggerID uint) int64 {
	var n int64
	db.Model(&model.TriggerLog{}).Where("trigger_id = ?", triggerID).Count(&n)
	return n
}

// age pushes every logged alert back in time.
func age(db *gorm.DB, d time.Duration) {
	db.Model(&model.TriggerLog{}).Where("1 = 1").Update("created_at", time.Now().Add(-d))
}

func TestGPSAnomalySamePairReportedOnce(t *testing.T) {
	db := noiseDB(t)
	trig := model.Trigger{Name: "gps", ConditionType: model.CONDITION_GPS_ANOMALY, IsActive: true}
	require.NoError(t, db.Create(&trig).Error)
	uid := uint(5)
	require.NoError(t, db.Create(&shiftsModel.Shift{Name: "s", CreatorId: 1, StartTime: time.Now(), EndTime: time.Now().Add(time.Hour),
		AssignedPersonnelId: &uid, Status: shiftsModel.ShiftStatusActive}).Error)
	now := time.Now()
	// about 111 km in 60 s
	require.NoError(t, db.Create(&userModel.LocationHistory{UserId: uid, Latitude: 6.0, Longitude: 3.0, CreatedAt: now.Add(-60 * time.Second)}).Error)
	require.NoError(t, db.Create(&userModel.LocationHistory{UserId: uid, Latitude: 7.0, Longitude: 3.0, CreatedAt: now}).Error)

	usecase.ProcessTimeBasedRules()
	require.EqualValues(t, 1, logCount(db, trig.ID))

	// 7 hours later (past the 6 h cooldown) the SAME pair is still the newest: silent
	age(db, 7*time.Hour)
	usecase.ProcessTimeBasedRules()
	require.EqualValues(t, 1, logCount(db, trig.ID))

	// a NEW jump inside the cooldown is silent, after it reports
	require.NoError(t, db.Create(&userModel.LocationHistory{UserId: uid, Latitude: 6.0, Longitude: 3.0, CreatedAt: now.Add(60 * time.Second)}).Error)
	age(db, 1*time.Hour)
	usecase.ProcessTimeBasedRules()
	require.EqualValues(t, 1, logCount(db, trig.ID))
	age(db, 7*time.Hour)
	usecase.ProcessTimeBasedRules()
	require.EqualValues(t, 2, logCount(db, trig.ID))
}

func TestBlacklistMatchDuplicateWithinAnHourIsSilent(t *testing.T) {
	db := noiseDB(t)
	ou := userModel.OtherUsers{Name: "John Doe", Tag: "regular", CreatorId: 1}
	require.NoError(t, db.Create(&ou).Error)
	require.NoError(t, db.Create(&blacklistModel.BlacklistEntry{OtherUserId: &ou.ID, BlacklistType: "person", Reason: "x", IsActive: true}).Error)
	trig := model.Trigger{Name: "bl", ConditionType: model.CONDITION_BLACKLIST_MATCH, IsActive: true}
	require.NoError(t, db.Create(&trig).Error)

	mk := func() incidentModel.Incident {
		inc := incidentModel.Incident{IncidentCode: nextCode(), OtherSuspectID: &ou.ID, Type: "Theft"}
		require.NoError(t, db.Create(&inc).Error)
		return inc
	}
	usecase.ProcessRules(mk())
	require.EqualValues(t, 1, logCount(db, trig.ID))
	usecase.ProcessRules(mk())
	usecase.ProcessRules(mk())
	require.EqualValues(t, 1, logCount(db, trig.ID))

	age(db, 61*time.Minute)
	usecase.ProcessRules(mk())
	require.EqualValues(t, 2, logCount(db, trig.ID))
}

func TestIncidentFrequencyDuplicateWithinAnHourIsSilent(t *testing.T) {
	db := noiseDB(t)
	trig := model.Trigger{Name: "freq", ConditionType: model.CONDITION_INCIDENT_FREQUENCY, ThresholdValue: "2", IsActive: true}
	require.NoError(t, db.Create(&trig).Error)

	mk := func() incidentModel.Incident {
		loc := incidentModel.IncidentLocation{Region: "Zone A"}
		require.NoError(t, db.Create(&loc).Error)
		inc := incidentModel.Incident{IncidentCode: nextCode(), Type: "Fight", IncidentLocationID: &loc.ID, IncidentLocation: &loc}
		require.NoError(t, db.Create(&inc).Error)
		return inc
	}
	mk() // first one: below threshold
	usecase.ProcessRules(mk())
	require.EqualValues(t, 1, logCount(db, trig.ID))
	usecase.ProcessRules(mk())
	usecase.ProcessRules(mk())
	require.EqualValues(t, 1, logCount(db, trig.ID))

	age(db, 61*time.Minute)
	// the 15-minute window still holds the earlier incidents, so it fires again
	usecase.ProcessRules(mk())
	require.EqualValues(t, 2, logCount(db, trig.ID))
}

// nextCode gives every test incident its own code: the generated one is built from the clock and two incidents made in the same
// instant collided now and then (a test problem, not an alert problem).
var codeCounter int64

func nextCode() string {
	codeCounter++
	return fmt.Sprintf("NOISE-%d", codeCounter)
}
