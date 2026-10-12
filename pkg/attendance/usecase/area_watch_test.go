package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/attendance/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func awWorld(t *testing.T, checkedInAt time.Time) (*gorm.DB, userModel.Users) {
	db, _, p := gWorld(t, "una")
	require.NoError(t, db.AutoMigrate(&notificationsModel.Notification{}, &userModel.CurrentLocation{}))
	var op uint
	db.Table("operations").Select("id").Scan(&op)
	require.NoError(t, db.Create(&model.Attendance{UserId: p[0].ID, OperationId: op, Day: "2026-10-11", CheckedInAt: checkedInAt}).Error)
	return db, p[0]
}

func awCount(db *gorm.DB, title string) int64 {
	var n int64
	// the admin is the only recipient in these worlds
	db.Model(&notificationsModel.Notification{}).Where("title = ?", title).Count(&n)
	return n
}

const outLat = 0.01 // about 1.1 km north of the venue pin: outside the 100 m circle

func TestVenueExitFlappingPhoneAlertsOnceThenAgainAfterCooldown(t *testing.T) {
	t0 := time.Date(2026, 10, 11, 10, 0, 0, 0, time.UTC)
	db, u := awWorld(t, t0.Add(-time.Hour))
	ping := func(lat float64, at time.Duration) { checkVenueExitAt(u.ID, venueLat+lat, venueLng, t0.Add(at)) }

	ping(outLat, 0)
	ping(outLat, 3*time.Minute) // left sent
	require.EqualValues(t, 1, awCount(db, "Left the venue area"))
	ping(0, 4*time.Minute) // back sent
	require.EqualValues(t, 1, awCount(db, "Back in the venue area"))

	// flap again inside the cooldown: nothing new, including no "back"
	ping(outLat, 5*time.Minute)
	ping(outLat, 8*time.Minute)
	ping(0, 9*time.Minute)
	ping(outLat, 10*time.Minute)
	ping(outLat, 13*time.Minute)
	ping(0, 14*time.Minute)
	require.EqualValues(t, 1, awCount(db, "Left the venue area"))
	require.EqualValues(t, 1, awCount(db, "Back in the venue area"))

	// a flap after the cooldown (20 min after the first "left" at +3m) sends again
	ping(outLat, 30*time.Minute)
	ping(outLat, 33*time.Minute)
	require.EqualValues(t, 2, awCount(db, "Left the venue area"))
	ping(0, 34*time.Minute)
	require.EqualValues(t, 2, awCount(db, "Back in the venue area"))
}

func TestGoneQuietCooldownAndMatchingBackOnline(t *testing.T) {
	now := time.Date(2026, 10, 11, 12, 0, 0, 0, time.UTC)
	db, u := awWorld(t, now.Add(-20*time.Minute))
	offline := map[uint]bool{}
	online := map[uint]bool{u.ID: true}

	checkGoneQuietAt(now, offline)
	require.EqualValues(t, 1, awCount(db, "Gone quiet"))
	checkGoneQuietAt(now.Add(time.Minute), online)
	require.EqualValues(t, 1, awCount(db, "Back online"))

	// goes quiet again 5 minutes later: inside the 30 minute cooldown, silent both ways
	checkGoneQuietAt(now.Add(5*time.Minute), offline)
	checkGoneQuietAt(now.Add(6*time.Minute), online)
	require.EqualValues(t, 1, awCount(db, "Gone quiet"))
	require.EqualValues(t, 1, awCount(db, "Back online"))

	// after the cooldown it alerts again
	checkGoneQuietAt(now.Add(40*time.Minute), offline)
	require.EqualValues(t, 2, awCount(db, "Gone quiet"))
	checkGoneQuietAt(now.Add(41*time.Minute), online)
	require.EqualValues(t, 2, awCount(db, "Back online"))
}

func TestGoneQuietIgnoresCheckInsOlderThan24Hours(t *testing.T) {
	now := time.Date(2026, 10, 11, 12, 0, 0, 0, time.UTC)
	db, _ := awWorld(t, now.Add(-25*time.Hour))
	checkGoneQuietAt(now, map[uint]bool{})
	require.EqualValues(t, 0, awCount(db, "Gone quiet"))
}
