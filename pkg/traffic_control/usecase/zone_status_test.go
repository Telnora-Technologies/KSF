package usecase

// Parking zone status: officers update the count, a zone fills, the alert names the other
// zones with room, and it reaches traffic, the Gideon and Admin - never M&E.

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

func zoneUser(t *testing.T, db *gorm.DB, name string, role userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: name, Lastname: "Z", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	if role != "" {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = []userModel.UserRoles{{UserId: u.ID, RoleID: &r.ID, Role: &r}}
	}
	return u
}

func TestZoneStatus_CountFullRouteAndWhoIsAlerted(t *testing.T) {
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
	me := zoneUser(t, db, "mande", userModel.ROLE_MONITORING)
	officer := zoneUser(t, db, "officerA", userModel.ROLE_TRAFFIC_UNIT)
	other := zoneUser(t, db, "officerB", userModel.ROLE_TRAFFIC_UNIT)
	gideon := zoneUser(t, db, "gid", userModel.ROLE_GIDEON)
	require.NoError(t, db.Create(&opModel.Operations{Name: "Run", Status: opModel.OperationStatusActive, GideonId: gideon.ID}).Error)

	zoneA := tcModel.ParkingZone{Name: "Zone A", Address: "x", CreatorId: admin.ID, Capacity: 250, IsOpen: true}
	zoneB := tcModel.ParkingZone{Name: "Zone B", Address: "x", CreatorId: admin.ID, Capacity: 300, Occupied: 100, IsOpen: true}
	zoneC := tcModel.ParkingZone{Name: "Zone C", Address: "x", CreatorId: admin.ID, Capacity: 120, Occupied: 120, IsOpen: true}
	require.NoError(t, db.Create(&zoneA).Error)
	require.NoError(t, db.Create(&zoneB).Error)
	require.NoError(t, db.Create(&zoneC).Error)
	require.NoError(t, db.Create(&tcModel.ZoneOfficerAssignment{ZoneID: zoneA.ID, OfficerID: officer.ID, IsActive: true}).Error)

	// An officer who is not on the zone cannot update it; the one assigned can.
	_, err = UpdateZoneCount(zoneA.ID, tcModel.ZoneCountRequest{Count: 10}, other)
	require.Error(t, err)
	got, err := UpdateZoneCount(zoneA.ID, tcModel.ZoneCountRequest{Count: 100, Note: "halfway"}, officer)
	require.NoError(t, err)
	require.Equal(t, 100, got.Occupied)
	require.False(t, got.IsFull)

	// Reaching capacity marks the zone full on its own and alerts the right people.
	got, err = UpdateZoneCount(zoneA.ID, tcModel.ZoneCountRequest{Count: 250, Note: "250 cars, full"}, officer)
	require.NoError(t, err)
	require.True(t, got.IsFull)
	require.Len(t, got.RouteToZones, 1, "only Zone B has room: Zone C is full to capacity")
	require.Equal(t, "Zone B", got.RouteToZones[0].Name)
	require.Equal(t, 200, got.RouteToZones[0].SpacesLeft)

	var notes []notificationsModel.Notification
	require.NoError(t, db.Where("reference_type = ?", "parking_zone_full").Find(&notes).Error)
	told := map[uint]bool{}
	for _, n := range notes {
		told[n.UserId] = true
	}
	require.True(t, told[other.ID], "other traffic officers are alerted")
	require.True(t, told[gideon.ID], "the Gideon of a running operation is alerted")
	require.True(t, told[admin.ID], "Admin is alerted")
	require.False(t, told[me.ID], "M&E is not alerted")
	require.False(t, told[officer.ID], "the person who reported is not alerted")

	// The history keeps every update; reopening clears the full state.
	hist, err := GetZoneHistory(zoneA.ID)
	require.NoError(t, err)
	require.GreaterOrEqual(t, len(hist), 3)
	// An officer can record MORE cars than the capacity; the zone shows how far over it is, and
	// the lead and Admin (not the other officers again) are told as the count keeps rising.
	lead := zoneUser(t, db, "tlead", userModel.ROLE_TRAFFIC_UNIT)
	var runningOp opModel.Operations
	require.NoError(t, db.First(&runningOp).Error)
	require.NoError(t, db.Create(&specialModel.SpecialRoleAssignment{UserID: lead.ID, OperationID: runningOp.ID, Role: specialModel.SpecialRole(userModel.ROLE_TRAFFIC_UNIT), IsLead: true, AssignedByID: admin.ID}).Error)
	over, err := UpdateZoneCount(zoneA.ID, tcModel.ZoneCountRequest{Count: 270}, officer)
	require.NoError(t, err)
	require.Equal(t, 270, over.Occupied)
	require.Equal(t, 20, over.OverBy)
	require.Equal(t, 250, over.Capacity, "the lead's capacity is never changed by an officer")
	var overNotes []notificationsModel.Notification
	require.NoError(t, db.Where("title LIKE ?", "Parking zone over capacity%").Find(&overNotes).Error)
	overTold := map[uint]bool{}
	for _, n := range overNotes {
		overTold[n.UserId] = true
		require.Contains(t, n.Body, "Zone A is over capacity: 270 cars, space for 250.")
	}
	require.True(t, overTold[lead.ID], "the Traffic team lead is told")
	require.True(t, overTold[admin.ID], "Admin is told")
	require.False(t, overTold[me.ID], "M&E is not told")
	require.False(t, overTold[officer.ID], "the officer who reported it is not told")

	// A zone still at capacity cannot be reopened until the count is lowered.
	_, err = ReopenZone(zoneA.ID, tcModel.ZoneReopenRequest{Note: "space again"}, officer)
	require.Error(t, err)
	lowered := 200
	re, err := ReopenZone(zoneA.ID, tcModel.ZoneReopenRequest{Note: "space again", Count: &lowered}, officer)
	require.NoError(t, err)
	require.False(t, re.IsFull)
	require.Equal(t, 200, re.Occupied)

	// A zone can also be marked full by hand, naming the zones to send cars to.
	byHand, err := MarkZoneFull(zoneB.ID, tcModel.ZoneFullRequest{Note: "blocked entrance", RouteTo: []uint{zoneA.ID}}, admin)
	require.NoError(t, err)
	require.True(t, byHand.IsFull)
	require.Len(t, byHand.RouteToZones, 1)
	require.Equal(t, "Zone A", byHand.RouteToZones[0].Name)
}