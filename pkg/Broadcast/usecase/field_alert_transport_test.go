package usecase

import (
	"testing"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/Broadcast/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// Owner decision: an M&E-only account gets no transport data anywhere. An alert sounded by Transport staff must not
// reach one; Admin and people who also hold a Transport role still get it.
func TestTransportAlertSkipsMonitoringOnlyAccounts(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &operationsModel.Operations{}, &specialModel.SpecialRoleAssignment{}))
	database.SetTestDB(db)

	mk := func(name string, roles ...userModel.Role) userModel.Users {
		u := userModel.Users{Firstname: name, Lastname: "T", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
		require.NoError(t, db.Create(&u).Error)
		for _, role := range roles {
			r := userModel.Roles{}
			require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
			require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		}
		require.NoError(t, u.GetRoles())
		return u
	}
	driver := mk("driver", userModel.ROLE_TRANSPORT_DISPATCHER)
	meOnly := mk("meonly", userModel.ROLE_MONITORING)
	meLead := mk("melead", userModel.ROLE_MONITORING, userModel.ROLE_TRANSPORT_LEAD)
	admin := mk("admin", userModel.ROLE_ADMIN)
	qrf := mk("qrf", userModel.ROLE_QUICK_RESPONSE)

	emergency := model.Broadcast{Type: "emergency"}
	ids, isAlert, err := fieldAlertRecipientIds(emergency, driver)
	require.NoError(t, err)
	require.True(t, isAlert)
	require.NotContains(t, ids, meOnly.ID, "an M&E-only account never gets a transport alert")
	require.Contains(t, ids, meLead.ID, "M&E who is also Transport still does")
	require.Contains(t, ids, admin.ID)
	require.Contains(t, ids, qrf.ID)

	// Naming M&E as the recipient by role changes nothing for an M&E-only account.
	byName := model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{roleTarget(userModel.ROLE_MONITORING)}}
	ids, _, err = fieldAlertRecipientIds(byName, driver)
	require.NoError(t, err)
	require.NotContains(t, ids, meOnly.ID)
	require.Contains(t, ids, meLead.ID)

	// A field officer's alert is unchanged: M&E still gets it.
	field := mk("field", userModel.ROLE_ACCESS_CONTROL)
	ids, _, err = fieldAlertRecipientIds(emergency, field)
	require.NoError(t, err)
	require.Contains(t, ids, meOnly.ID)
}
