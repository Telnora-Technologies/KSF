package test

import (
	"testing"

	"github.com/ksf-service/config/database"
	blacklistModel "github.com/ksf-service/pkg/blacklist/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/rule_engine/model"
	"github.com/ksf-service/pkg/rule_engine/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupTestDB() *gorm.DB {
	db, _ := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	database.SetTestDB(db)
	db.AutoMigrate(&userModel.Users{}, &userModel.OtherUsers{}, &blacklistModel.BlacklistEntry{}, &model.Trigger{}, &model.TriggerLog{}, &incidentModel.Incident{})
	return db
}

func TestEvaluateBlacklistMatch(t *testing.T) {
	db := setupTestDB()

	// 1. Create a blacklisted user
	otherUser := userModel.OtherUsers{Name: "John Doe", PlateNumber: "ABC-123", Tag: "regular", CreatorId: 1}
	db.Create(&otherUser)

	blacklistEntry := blacklistModel.BlacklistEntry{
		OtherUserId:   &otherUser.ID,
		BlacklistType: "person",
		Reason:        "Suspicious activity",
		IsActive:      true,
	}
	db.Create(&blacklistEntry)

	// 2. Create a trigger for blacklist matches
	trigger := model.Trigger{
		Name:          "Blacklist Alert",
		ConditionType: model.CONDITION_BLACKLIST_MATCH,
		IsActive:      true,
	}
	db.Create(&trigger)

	// 3. Simulate an incident with this user
	incident := incidentModel.Incident{
		SuspectName: "John Doe",
		Type:        "Theft",
	}
	db.Create(&incident)

	// 4. Run ProcessRules
	usecase.ProcessRules(incident)

	// 5. Verify a log was created
	var logs []model.TriggerLog
	db.Find(&logs)

	assert.True(t, len(logs) > 0, "A trigger log should have been created")
	if len(logs) > 0 {
		assert.Equal(t, trigger.ID, logs[0].TriggerID)
		assert.Contains(t, logs[0].Details, "Matched suspect name: John Doe")
	}
}
