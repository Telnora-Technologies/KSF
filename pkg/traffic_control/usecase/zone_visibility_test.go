package usecase

// Who sees which parking zones: an officer sees only the zone they are on; the Traffic Team Lead,
// Admin and people who are not Traffic officers see every zone.

import (
	"testing"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	specialModel "github.com/ksf-service/pkg/special_roles/model"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func zoneNames(zones []tcModel.ParkingZone) []string {
	names := make([]string, 0, len(zones))
	for _, z := range zones {
		names = append(names, z.Name)
	}
	return names
}

func TestGetAllParkingZones_OfficersSeeOnlyTheirOwnZone(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&opModel.Operations{}, &specialModel.SpecialRoleAssignment{}, &notificationsModel.Notification{},
		&tcModel.ParkingZone{}, &tcModel.ZoneOfficerAssignment{}, &tcModel.ParkingZoneLog{},
	))
	database.SetTestDB(db)

	admin := zoneUser(t, db, "adm", userModel.ROLE_ADMIN)
	gideon := zoneUser(t, db, "gid", userModel.ROLE_GIDEON)
	lead := zoneUser(t, db, "tlead", userModel.ROLE_TRAFFIC_UNIT)
	onA := zoneUser(t, db, "onA", userModel.ROLE_TRAFFIC_UNIT)
	noZone := zoneUser(t, db, "noZone", userModel.ROLE_TRAFFIC_UNIT)

	op := opModel.Operations{Name: "Run", Status: opModel.OperationStatusActive, GideonId: gideon.ID}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&specialModel.SpecialRoleAssignment{UserID: lead.ID, OperationID: op.ID, Role: specialModel.SpecialRole(userModel.ROLE_TRAFFIC_UNIT), IsLead: true, AssignedByID: admin.ID}).Error)
	for _, name := range []string{"Zone A", "Zone B", "Zone C"} {
		require.NoError(t, db.Create(&tcModel.ParkingZone{Name: name, Address: "x", CreatorId: admin.ID, Capacity: 100, IsOpen: true}).Error)
	}
	var zoneA tcModel.ParkingZone
	require.NoError(t, db.Where("name = ?", "Zone A").First(&zoneA).Error)
	require.NoError(t, db.Create(&tcModel.ZoneOfficerAssignment{ZoneID: zoneA.ID, OfficerID: onA.ID, IsActive: true}).Error)

	got, err := GetAllParkingZones(onA)
	require.NoError(t, err)
	require.Equal(t, []string{"Zone A"}, zoneNames(got), "an officer on Zone A sees only Zone A")

	got, err = GetAllParkingZones(noZone)
	require.NoError(t, err)
	require.Empty(t, got, "a Traffic officer with no zone yet sees none")

	for name, actor := range map[string]userModel.Users{"team lead": lead, "admin": admin, "gideon": gideon} {
		got, err = GetAllParkingZones(actor)
		require.NoError(t, err)
		require.Len(t, got, 3, "%s sees every zone", name)
	}

	// Moving the officer to another zone moves what they see.
	var zoneB tcModel.ParkingZone
	require.NoError(t, db.Where("name = ?", "Zone B").First(&zoneB).Error)
	_, err = AssignOfficerToZone(zoneB.ID, onA.ID, lead)
	require.NoError(t, err)
	got, err = GetAllParkingZones(onA)
	require.NoError(t, err)
	require.Equal(t, []string{"Zone B"}, zoneNames(got))
}
