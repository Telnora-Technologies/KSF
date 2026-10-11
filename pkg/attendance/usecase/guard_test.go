package usecase

import (
	"testing"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/attendance/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

const (
	venueLat = 6.5000
	venueLng = 3.3000
)

func gDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{}, &model.Attendance{},
		&model.UserDevice{}, &model.CheckAttempt{}, &incidentModel.IncidentLocation{}, &incidentModel.Incident{}))
	database.SetTestDB(db)
	return db
}

func gUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: name, Lastname: "T", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

// A running operation with a 100 m venue circle, with the given people rostered.
func gWorld(t *testing.T, names ...string) (*gorm.DB, userModel.Users, []userModel.Users) {
	db := gDB(t)
	admin := gUser(t, db, "admin1", userModel.ROLE_ADMIN)
	lat, lng, rad := venueLat, venueLng, uint(100)
	op := opModel.Operations{Name: "Op", Venue: "v", EventDate: "2026-10-11", StartTime: "08:00", EndTime: "23:59",
		CreatorId: admin.ID, Status: "active", VenueLatitude: &lat, VenueLongitude: &lng, VenueRadiusM: &rad}
	require.NoError(t, db.Create(&op).Error)
	var people []userModel.Users
	for _, n := range names {
		u := gUser(t, db, n)
		require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{UserID: u.ID, OperationID: op.ID, Role: "access_control", AssignedByID: admin.ID}).Error)
		people = append(people, u)
	}
	return db, admin, people
}

func f(v float64) *float64 { return &v }

// about 0.001 degrees of latitude = 111 m
func at(dLat float64) model.CheckRequest {
	return model.CheckRequest{Latitude: venueLat + dLat, Longitude: venueLng, AccuracyM: f(10), DeviceId: "dev-a", UnlockMethod: "biometric"}
}

func TestInsideVenueCheckInWorksAndRegistersPhone(t *testing.T) {
	db, _, p := gWorld(t, "una")
	v, err := CheckIn(p[0], at(0.0002)) // ~22 m
	require.NoError(t, err)
	require.Equal(t, "biometric", v.UnlockMethod)
	var n int64
	db.Model(&model.UserDevice{}).Where("user_id = ?", p[0].ID).Count(&n)
	require.EqualValues(t, 1, n)
}

func TestOutsideVenueIsRefusedAndLogged(t *testing.T) {
	db, _, p := gWorld(t, "una")
	_, err := CheckIn(p[0], at(0.003)) // ~333 m
	require.Error(t, err)
	require.Contains(t, err.Error(), "from the venue")
	var a model.CheckAttempt
	require.NoError(t, db.First(&a).Error)
	require.Equal(t, model.ReasonOutside, a.Reason)
	require.Equal(t, "in", a.Kind)
	require.NotNil(t, a.DistanceM)
	var att int64
	db.Model(&model.Attendance{}).Count(&att)
	require.EqualValues(t, 0, att)
}

func TestAccuracyAllowanceIsCapped(t *testing.T) {
	_, _, p := gWorld(t, "una", "uche")
	// ~144 m away: outside 100 m, but inside 100 + 50 when the phone says +/-50 m.
	r := at(0.0013)
	r.AccuracyM = f(50)
	_, err := CheckIn(p[0], r)
	require.NoError(t, err)
	// ~178 m away with accuracy 90: allowance capped at 50, so 150 m limit -> refused.
	r2 := at(0.0016)
	r2.AccuracyM = f(90)
	r2.DeviceId = "dev-b"
	_, err = CheckIn(p[1], r2)
	require.Error(t, err)
}

func TestWeakSignalFakeLocationAndNoUnlockAreRefused(t *testing.T) {
	_, _, p := gWorld(t, "una")
	r := at(0)
	r.AccuracyM = f(150)
	_, err := CheckIn(p[0], r)
	require.ErrorContains(t, err, "too weak")

	r = at(0)
	r.MockLocation = true
	_, err = CheckIn(p[0], r)
	require.ErrorContains(t, err, "fake")

	r = at(0)
	r.UnlockMethod = "none"
	_, err = CheckIn(p[0], r)
	require.ErrorContains(t, err, "confirm it is you")
}

func TestAnotherPhoneIsRefusedUntilAdminResets(t *testing.T) {
	db, admin, p := gWorld(t, "una")
	_, err := CheckIn(p[0], at(0))
	require.NoError(t, err)
	_, err = CheckOut(p[0], func() model.CheckRequest { r := at(0); r.DeviceId = "someone-elses"; return r }())
	require.ErrorContains(t, err, "not the phone you registered")

	require.Error(t, ResetDevice(p[0], p[0].ID)) // not Admin
	require.NoError(t, ResetDevice(admin, p[0].ID))
	r := at(0)
	r.DeviceId = "new-phone"
	_, err = CheckOut(p[0], r)
	require.NoError(t, err)
	var d model.UserDevice
	require.NoError(t, db.Where("user_id = ?", p[0].ID).First(&d).Error)
	require.Equal(t, "new-phone", d.DeviceId)
}

func TestCheckOutAwayFromVenueIsRefused(t *testing.T) {
	_, _, p := gWorld(t, "una")
	_, err := CheckIn(p[0], at(0))
	require.NoError(t, err)
	_, err = CheckOut(p[0], at(0.005))
	require.ErrorContains(t, err, "check out")
}

func TestOlderPhonesSkipPhoneChecksButNotLocation(t *testing.T) {
	_, _, p := gWorld(t, "una", "uche")
	old := model.CheckRequest{Latitude: venueLat + 0.0001, Longitude: venueLng}
	_, err := CheckIn(p[0], old)
	require.NoError(t, err)
	far := model.CheckRequest{Latitude: venueLat + 0.01, Longitude: venueLng}
	_, err = CheckIn(p[1], far)
	require.ErrorContains(t, err, "from the venue")
}

func TestRequireSecureSwitchRefusesPhonesWithoutDetails(t *testing.T) {
	_, _, p := gWorld(t, "una")
	t.Setenv("REQUIRE_SECURE_CHECKIN", "true")
	_, err := CheckIn(p[0], model.CheckRequest{Latitude: venueLat, Longitude: venueLng})
	require.ErrorContains(t, err, "update the KSF app")
	_, err = CheckIn(p[0], at(0))
	require.NoError(t, err)
}

func TestAdminIsExempt(t *testing.T) {
	_, admin, _ := gWorld(t)
	r := at(0.05)
	r.UnlockMethod = "none"
	_, err := CheckIn(admin, r)
	require.NoError(t, err)
}
