package usecase

import (
	"fmt"
	"log"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/attendance/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
)

// leftAreaAfter is how long a person must stay beyond the venue circle before
// "left the area" goes out, so one bad GPS reading or a walk to the car park does
// not raise an alarm. Phones report every 30 seconds, so this is about four
// readings in a row.
const leftAreaAfter = 2 * time.Minute

// CheckVenueExit runs on every location ping. For each operation the person is
// checked in to (today, not checked out, running, with a venue pin) it tells the
// operation's Gideon and the person's team lead once when they have been outside
// the circle for leftAreaAfter, and once more when they are back. Nothing is
// blocked; it only informs. Errors are logged, never returned: a ping must never
// fail because of this.
func CheckVenueExit(userID uint, lat, lng float64) {
	db := database.GetDB()
	var open []model.Attendance
	if err := db.Table("attendances").
		Joins("JOIN operations ON operations.id = attendances.operation_id AND operations.status = ? AND operations.venue_latitude IS NOT NULL AND operations.venue_longitude IS NOT NULL", operationActive).
		Where("attendances.user_id = ? AND attendances.day = ? AND attendances.checked_out_at IS NULL", userID, model.DayKey(time.Now())).
		Select("attendances.*").
		Scan(&open).Error; err != nil {
		log.Println("CheckVenueExit: could not load check-ins:", err)
		return
	}
	now := time.Now()
	for _, rec := range open {
		_, outside, ok := venueDistance(db, rec.OperationId, lat, lng)
		if !ok {
			continue
		}
		switch {
		case outside && rec.OutsideSince == nil:
			db.Model(&model.Attendance{}).Where("id = ?", rec.ID).Update("outside_since", now)
		case outside && !rec.LeftAlerted && now.Sub(*rec.OutsideSince) >= leftAreaAfter:
			// The conditional update is what makes this once-only when two pings race.
			res := db.Model(&model.Attendance{}).Where("id = ? AND left_alerted = ?", rec.ID, false).Update("left_alerted", true)
			if res.Error == nil && res.RowsAffected > 0 {
				notifyAreaChange(rec, true, *rec.OutsideSince)
			}
		case !outside && rec.OutsideSince != nil:
			res := db.Model(&model.Attendance{}).Where("id = ?", rec.ID).
				Updates(map[string]interface{}{"outside_since": nil, "left_alerted": false})
			// Only say "back" if "left" was actually sent.
			if res.Error == nil && rec.LeftAlerted {
				notifyAreaChange(rec, false, now)
			}
		}
	}
}

// areaRecipients: the operation's Gideon, the person's team lead(s) (leads of the
// same role on the same operation), and every Admin and M&E - never the person
// themselves.
func areaRecipients(rec model.Attendance) []uint {
	db := database.GetDB()
	var ids []uint
	if err := db.Raw(`SELECT o.gideon_id FROM operations o WHERE o.id = ? AND o.gideon_id <> 0
		UNION
		SELECT tl.user_id FROM special_role_assignments mine
		JOIN special_role_assignments tl ON tl.operation_id = mine.operation_id AND tl.role = mine.role AND tl.is_lead = true
		WHERE mine.operation_id = ? AND mine.user_id = ?
		UNION
		SELECT u.id FROM users u
		JOIN user_roles ur ON ur.user_id = u.id
		JOIN roles r ON r.id = ur.role_id AND r.name IN (?, ?)
		WHERE u.deleted_at IS NULL`, rec.OperationId, rec.OperationId, rec.UserId, string(userModel.ROLE_ADMIN), string(userModel.ROLE_MONITORING)).Scan(&ids).Error; err != nil {
		log.Println("CheckVenueExit: could not find who to tell:", err)
		return nil
	}
	out := ids[:0]
	for _, id := range ids {
		if id != 0 && id != rec.UserId {
			out = append(out, id)
		}
	}
	return out
}

func notifyAreaChange(rec model.Attendance, left bool, since time.Time) {
	db := database.GetDB()
	var who struct{ Firstname, Lastname string }
	db.Table("users").Select("firstname, lastname").Where("id = ?", rec.UserId).Scan(&who)
	var opName string
	db.Table("operations").Select("name").Where("id = ?", rec.OperationId).Scan(&opName)

	title := "Left the venue area"
	body := fmt.Sprintf("%s %s has been outside the venue area of %s since %s.", who.Firstname, who.Lastname, opName, since.In(model.WAT).Format("15:04"))
	if !left {
		title = "Back in the venue area"
		body = fmt.Sprintf("%s %s is back inside the venue area of %s.", who.Firstname, who.Lastname, opName)
	}
	refID := rec.OperationId
	for _, id := range areaRecipients(rec) {
		if _, err := notificationsUsecase.CreateNotification(id, notificationsModel.NotifOperationalUpdate, title, body, "left_area", &refID); err != nil {
			log.Println("CheckVenueExit: could not notify user", id, err)
		}
	}
}
