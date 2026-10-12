package usecase

import (
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/attendance/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	presenceUsecase "github.com/ksf-service/pkg/presence/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
)

// leftAreaAfter is how long a person must stay beyond the venue circle before
// "left the area" goes out, so one bad GPS reading or a walk to the car park does
// not raise an alarm. Phones report every 30 seconds, so this is about four
// readings in a row.
const leftAreaAfter = 2 * time.Minute

// leftAreaCooldown: once "left the area" has been sent for a check-in, no second one
// goes out for the same check-in within this time (and no matching "back"), so a
// phone whose GPS flaps at the edge of the circle does not flood the chain.
const leftAreaCooldown = 20 * time.Minute

// goneQuietCooldown is the same idea for "gone quiet" / "back online".
const goneQuietCooldown = 30 * time.Minute

// goneQuietMaxAge: only check-ins from the last 24 hours are watched for going quiet,
// so a check-in somebody forgot to close days ago never alerts.
const goneQuietMaxAge = 24 * time.Hour

// CheckVenueExit runs on every location ping. For each operation the person is
// checked in to (today, not checked out, running, with a venue pin) it tells the
// operation's Gideon and the person's team lead once when they have been outside
// the circle for leftAreaAfter, and once more when they are back. Nothing is
// blocked; it only informs. Errors are logged, never returned: a ping must never
// fail because of this.
func CheckVenueExit(userID uint, lat, lng float64) {
	checkVenueExitAt(userID, lat, lng, time.Now())
}

func checkVenueExitAt(userID uint, lat, lng float64, now time.Time) {
	db := database.GetDB()
	var open []model.Attendance
	if err := db.Table("attendances").
		Joins("JOIN operations ON operations.id = attendances.operation_id AND operations.status = ? AND operations.venue_latitude IS NOT NULL AND operations.venue_longitude IS NOT NULL", operationActive).
		// open on a running operation: stays watched on day 2, day 3... until the person checks out
		Where("attendances.user_id = ? AND attendances.checked_out_at IS NULL", userID).
		Select("attendances.*").
		Scan(&open).Error; err != nil {
		log.Println("CheckVenueExit: could not load check-ins:", err)
		return
	}
	for _, rec := range open {
		_, outside, ok := venueDistance(db, rec.OperationId, lat, lng)
		if !ok {
			continue
		}
		switch {
		case outside && rec.OutsideSince == nil:
			db.Model(&model.Attendance{}).Where("id = ?", rec.ID).Update("outside_since", now)
		case outside && !rec.LeftAlerted && now.Sub(*rec.OutsideSince) >= leftAreaAfter:
			// Flapping GPS: a "left" went out recently for this check-in, so stay silent
			// (left_alerted stays false, so the matching "back" is silent too).
			if rec.LeftAlertedAt != nil && now.Sub(*rec.LeftAlertedAt) < leftAreaCooldown {
				continue
			}
			// The conditional update is what makes this once-only when two pings race.
			res := db.Model(&model.Attendance{}).Where("id = ? AND left_alerted = ?", rec.ID, false).
				Updates(map[string]interface{}{"left_alerted": true, "left_alerted_at": now})
			if res.Error == nil && res.RowsAffected > 0 {
				notifyAreaChange(rec, true, *rec.OutsideSince)
			}
		case !outside && rec.OutsideSince != nil:
			// One writer wins: the conditional update is what stops two overlapping
			// pings both announcing the return.
			res := db.Model(&model.Attendance{}).Where("id = ? AND outside_since IS NOT NULL", rec.ID).
				Updates(map[string]interface{}{"outside_since": nil, "left_alerted": false})
			// Only say "back" if "left" was actually sent.
			if res.Error == nil && res.RowsAffected > 0 && rec.LeftAlerted {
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
	who, opName := personAndOperation(rec)
	title := "Left the venue area"
	body := fmt.Sprintf("%s has been outside the venue area of %s since %s.", who, opName, since.In(model.WAT).Format("15:04"))
	if !left {
		title = "Back in the venue area"
		body = fmt.Sprintf("%s is back inside the venue area of %s.", who, opName)
	}
	notifyRecipients(rec, title, body, "left_area")
}

func personAndOperation(rec model.Attendance) (who, opName string) {
	db := database.GetDB()
	var p struct{ Firstname, Lastname string }
	db.Table("users").Select("firstname, lastname").Where("id = ?", rec.UserId).Scan(&p)
	db.Table("operations").Select("name").Where("id = ?", rec.OperationId).Scan(&opName)
	return strings.TrimSpace(p.Firstname + " " + p.Lastname), opName
}

func notifyRecipients(rec model.Attendance, title, body, refType string) {
	refID := rec.OperationId
	for _, id := range areaRecipients(rec) {
		if _, err := notificationsUsecase.CreateNotification(id, notificationsModel.NotifOperationalUpdate, title, body, refType, &refID); err != nil {
			log.Println("area alert: could not notify user", id, err)
		}
	}
}

// goneQuietAfter is how long a checked-in person's phone may send nothing (no
// location, app not open) before the people above them are told.
const goneQuietAfter = 15 * time.Minute

// CheckGoneQuiet runs every minute. A person who is checked in (today, not
// checked out, on a running operation), whose app is not open and whose last
// location is older than goneQuietAfter, is "gone quiet": Gideon, team lead,
// Admin and M&E are told once, and once more when the signal returns. It only
// informs - a flat battery or no network looks the same as walking away.
func CheckGoneQuiet() {
	// If the online list could not be read (Redis down), skip this round: treating
	// everybody as offline would send a false Gone quiet to the whole chain.
	online, onlineOK := presenceUsecase.OnlineSetChecked()
	if !onlineOK {
		log.Println("CheckGoneQuiet: online list unavailable, skipping this round")
		return
	}
	checkGoneQuietAt(time.Now(), online)
}

func checkGoneQuietAt(now time.Time, online map[uint]bool) {
	db := database.GetDB()
	type row struct {
		model.Attendance
		LastSeen *time.Time
	}
	var rows []row
	if err := db.Table("attendances").
		Select("attendances.*, current_locations.updated_at AS last_seen").
		Joins("JOIN operations ON operations.id = attendances.operation_id AND operations.status = ?", operationActive).
		Joins("JOIN users ON users.id = attendances.user_id").
		Joins("LEFT JOIN current_locations ON current_locations.id = users.current_location_id").
		Where("attendances.checked_out_at IS NULL AND attendances.checked_in_at > ?", now.Add(-goneQuietMaxAge)).
		Scan(&rows).Error; err != nil {
		log.Println("CheckGoneQuiet: could not load check-ins:", err)
		return
	}
	for _, r := range rows {
		lastSignal := r.CheckedInAt
		if r.LastSeen != nil && r.LastSeen.After(lastSignal) {
			lastSignal = *r.LastSeen
		}
		quiet := !online[r.UserId] && now.Sub(lastSignal) >= goneQuietAfter
		switch {
		case quiet && !r.QuietAlerted:
			// Flapping network: a "gone quiet" went out recently for this check-in, so
			// stay silent (quiet_alerted stays false, so the matching "back online" is silent too).
			if r.QuietAlertedAt != nil && now.Sub(*r.QuietAlertedAt) < goneQuietCooldown {
				continue
			}
			res := db.Model(&model.Attendance{}).Where("id = ? AND quiet_alerted = ?", r.ID, false).
				Updates(map[string]interface{}{"quiet_alerted": true, "quiet_alerted_at": now})
			if res.Error == nil && res.RowsAffected > 0 {
				who, opName := personAndOperation(r.Attendance)
				notifyRecipients(r.Attendance, "Gone quiet",
					fmt.Sprintf("No signal from %s on %s since %s (%d minutes). Their phone may be off or out of network.", who, opName, lastSignal.In(model.WAT).Format("15:04"), int(now.Sub(lastSignal).Minutes())),
					"gone_quiet")
			}
		case !quiet && r.QuietAlerted:
			res := db.Model(&model.Attendance{}).Where("id = ? AND quiet_alerted = ?", r.ID, true).Update("quiet_alerted", false)
			if res.Error == nil && res.RowsAffected > 0 {
				who, opName := personAndOperation(r.Attendance)
				notifyRecipients(r.Attendance, "Back online", fmt.Sprintf("%s is reporting again on %s.", who, opName), "gone_quiet")
			}
		}
	}
}