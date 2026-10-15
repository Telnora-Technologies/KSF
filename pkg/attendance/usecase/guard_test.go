package usecase

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/attendance/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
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

// ---- one check-in and one check-out per OPERATION, whichever day of it they are made on ----

func multiDayWorld(t *testing.T) (*gorm.DB, userModel.Users, userModel.Users, opModel.Operations) {
	db, admin, people := gWorld(t, "una")
	var op opModel.Operations
	require.NoError(t, db.First(&op).Error)
	// a three-day operation that started two days ago and runs until tomorrow
	start := time.Now().In(timeutil.WAT).AddDate(0, 0, -2).Format("2006-01-02")
	end := time.Now().In(timeutil.WAT).AddDate(0, 0, 1).Format("2006-01-02")
	require.NoError(t, db.Model(&op).Updates(map[string]interface{}{"event_date": start, "end_date": end}).Error)
	return db, admin, people[0], op
}

func TestOneCheckInPerOperationEvenOnALaterDay(t *testing.T) {
	db, _, una, op := multiDayWorld(t)
	// Una checked in on day 1 of the operation
	d1 := time.Now().AddDate(0, 0, -2)
	require.NoError(t, db.Create(&model.Attendance{UserId: una.ID, OperationId: op.ID, Day: model.DayKey(d1), CheckedInAt: d1}).Error)

	// on day 3 she cannot check in again: it is one check-in for the operation
	_, err := CheckIn(una, at(0))
	require.ErrorContains(t, err, "already checked in for this operation")

	// the Check In card still shows her check-in (made two days ago), not "nothing today"
	st, err := GetMyStatus(una)
	require.NoError(t, err)
	require.Len(t, st.Records, 1)

	// the list by operation shows it too, the list by a day shows only that day
	views, err := List(una, 0, "")
	require.NoError(t, err)
	require.Len(t, views, 1)
	today, err := List(una, 0, model.DayKey(time.Now()))
	require.NoError(t, err)
	require.Len(t, today, 0)

	// she checks out on day 3: that closes the one check-in, hours run from day 1
	v, err := CheckOut(una, at(0))
	require.NoError(t, err)
	require.Greater(t, v.HoursWorked, 40.0)
	_, err = CheckOut(una, at(0))
	require.ErrorContains(t, err, "already checked out for this operation")
	// and checking in again is refused: one check-in, one check-out
	_, err = CheckIn(una, at(0))
	require.ErrorContains(t, err, "already checked in for this operation")
}

func TestFirstCheckInMayBeOnDayTwo(t *testing.T) {
	_, _, una, _ := multiDayWorld(t)
	v, err := CheckIn(una, at(0)) // nobody checked in on days 1 and 2; she does on day 3
	require.NoError(t, err)
	require.Equal(t, model.DayKey(time.Now()), v.Day)
	_, err = CheckIn(una, at(0))
	require.ErrorContains(t, err, "already checked in for this operation")
}

func TestDeviceStatusIsAdminOnlyAndNeverLeaksTheDeviceId(t *testing.T) {
	db, admin, p := gWorld(t, "mia")

	_, err := GetDeviceStatus(p[0], p[0].ID)
	require.True(t, IsNotAdmin(err), "a non-Admin must be refused")

	st, err := GetDeviceStatus(admin, p[0].ID)
	require.NoError(t, err)
	require.False(t, st.Registered)
	require.Nil(t, st.RegisteredAt)

	_, err = CheckIn(p[0], at(0)) // registers "dev-a"
	require.NoError(t, err)
	st, err = GetDeviceStatus(admin, p[0].ID)
	require.NoError(t, err)
	require.True(t, st.Registered)
	require.NotNil(t, st.RegisteredAt)
	raw, _ := json.Marshal(st)
	require.NotContains(t, string(raw), "dev-a")
	require.NotContains(t, string(raw), "device")

	_, err = GetDeviceStatus(admin, 99999)
	require.True(t, IsNotFound(err))
	require.NoError(t, db.Model(&userModel.Users{}).Where("id = ?", p[0].ID).Update("status", userModel.USER_STATUS_INACTIVE).Error)
	_, err = GetDeviceStatus(admin, p[0].ID)
	require.True(t, IsNotFound(err), "an inactive account is not found")
}

func TestResetDeviceSaysWhenThereWasNothingToReset(t *testing.T) {
	db, admin, p := gWorld(t, "mia")
	msg, err := ResetDeviceWithMessage(admin, p[0].ID)
	require.NoError(t, err)
	require.Equal(t, "mia has no registered phone, nothing to reset.", msg)
	var audits int64
	db.Model(&userModel.Audit{}).Where("details LIKE ?", "%reset the registered phone%").Count(&audits)

	_, err = CheckIn(p[0], at(0))
	require.NoError(t, err)
	msg, err = ResetDeviceWithMessage(admin, p[0].ID)
	require.NoError(t, err)
	require.Contains(t, msg, "Phone reset")
	st, _ := GetDeviceStatus(admin, p[0].ID)
	require.False(t, st.Registered)
	// the audit line is written in the background
	require.Eventually(t, func() bool {
		var after int64
		db.Model(&userModel.Audit{}).Where("details LIKE ?", "%reset the registered phone%").Count(&after)
		return after > audits
	}, 2*time.Second, 20*time.Millisecond, "a real reset is written to the audit log")

	_, err = ResetDeviceWithMessage(p[0], p[0].ID)
	require.True(t, IsNotAdmin(err))
}

// The phone checks the distance before it asks for a fingerprint, and then sends the attempt with no unlock. The
// server must log it as "outside the venue" (not as a missing unlock) and must not register the phone.
func TestFarAttemptWithoutUnlockIsLoggedAsOutsideAndRegistersNothing(t *testing.T) {
	db, _, p := gWorld(t, "una")
	req := at(0.003) // ~333 m
	req.UnlockMethod = ""
	_, err := CheckIn(p[0], req)
	require.Error(t, err)
	require.Contains(t, err.Error(), "from the venue")
	var a model.CheckAttempt
	require.NoError(t, db.Where("user_id = ?", p[0].ID).First(&a).Error)
	require.Equal(t, model.ReasonOutside, a.Reason)
	var n int64
	db.Model(&model.UserDevice{}).Where("user_id = ?", p[0].ID).Count(&n)
	require.EqualValues(t, 0, n)
}

func TestMyStatusOperationsCarryTheVenueCircle(t *testing.T) {
	_, _, p := gWorld(t, "una")
	ops, err := CandidateOperations(p[0])
	require.NoError(t, err)
	require.Len(t, ops, 1)
	require.NotNil(t, ops[0].VenueLatitude)
	require.NotNil(t, ops[0].VenueRadiusM)
	require.EqualValues(t, 100, *ops[0].VenueRadiusM)
}
