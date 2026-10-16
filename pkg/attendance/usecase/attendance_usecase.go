package usecase

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/attendance/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	presenceUsecase "github.com/ksf-service/pkg/presence/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/geo"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

const operationActive = "active" // operations.status of a running operation

// openCheckInWindow: a check-in that is still open this long after it was made is
// treated as stale and is no longer offered for check-out or watched (a shift is
// never longer than this).
const openCheckInWindow = 36 * time.Hour

// seesEveryone: Admin and M&E look across the whole organisation.
func seesEveryone(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) ||
		userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING)
}

// candidateOperations are the running operations the person belongs to: ones
// they command (Gideon) or are rostered on.
func candidateOperations(db *gorm.DB, actor userModel.Users) ([]model.OperationRef, error) {
	var ops []model.OperationRef
	err := db.Table("operations").
		Select("DISTINCT operations.id AS id, operations.name AS name, operations.venue_latitude AS venue_latitude, operations.venue_longitude AS venue_longitude, COALESCE(operations.venue_radius_m, ?) AS venue_radius_m", operationsModel.DefaultVenueRadiusM).
		Joins("LEFT JOIN special_role_assignments sra ON sra.operation_id = operations.id AND sra.user_id = ?", actor.ID).
		Where("operations.status = ? AND (sra.user_id = ? OR operations.gideon_id = ?)", operationActive, actor.ID, actor.ID).
		Order("operations.id").
		Scan(&ops).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ops, nil
}

// notStartedYet is the sentence for someone who is rostered on (or commands) a scheduled
// operation and on no running one: it has not started, so there is nothing to check in to yet.
// Blank when they have no scheduled operation.
func notStartedYet(db *gorm.DB, actor userModel.Users) string {
	var next struct {
		Name      string
		EventDate string
		StartTime string
	}
	err := db.Table("operations").
		Select("DISTINCT operations.name AS name, operations.event_date AS event_date, operations.start_time AS start_time").
		Joins("LEFT JOIN special_role_assignments sra ON sra.operation_id = operations.id AND sra.user_id = ?", actor.ID).
		Where("operations.status = ? AND (sra.user_id = ? OR operations.gideon_id = ?)", "scheduled", actor.ID, actor.ID).
		Order("operations.event_date, operations.start_time").
		Limit(1).Scan(&next).Error
	if err != nil || next.Name == "" {
		return ""
	}
	when := next.EventDate
	clock := next.StartTime
	if clock == "" {
		clock = "00:00"
	}
	if t, perr := time.ParseInLocation("2006-01-02 15:04", next.EventDate+" "+clock, timeutil.WAT); perr == nil {
		when = t.Format("Mon 2 Jan, 3:04 pm")
	}
	return "\"" + next.Name + "\" has not started yet. It starts " + when + " (Nigerian time). You can check in once it has started."
}

// pickOperation decides which operation a check-in/out is for: the one asked
// for (it must be one the person belongs to), or the only one they have, or
// none at all for someone on no operation (Admin, M&E).
func pickOperation(db *gorm.DB, actor userModel.Users, asked uint) (uint, error) {
	ops, err := candidateOperations(db, actor)
	if err != nil {
		return 0, err
	}
	if asked != 0 {
		for _, o := range ops {
			if o.ID == asked {
				return asked, nil
			}
		}
		if seesEveryone(actor) {
			var n int64
			if err := db.Table("operations").Where("id = ? AND status = ?", asked, operationActive).Count(&n).Error; err == nil && n > 0 {
				return asked, nil
			}
		}
		return 0, errors.New("you are not on that operation, or it is not running")
	}
	switch len(ops) {
	case 0:
		// Someone whose operation has not started yet cannot check in early.
		if !seesEveryone(actor) {
			if msg := notStartedYet(db, actor); msg != "" {
				return 0, errors.New(msg)
			}
		}
		return 0, nil
	case 1:
		return ops[0].ID, nil
	default:
		return 0, errors.New("you are on more than one running operation - choose which one you are checking in for")
	}
}

// venueDistance measures how far (metres) a position is from the operation's
// venue pin, and whether that is outside the pin's radius. ok is false when the
// operation has no pin (or is no operation at all), so there is nothing to say.
func venueDistance(db *gorm.DB, operationID uint, lat, lng float64) (meters float64, outside bool, ok bool) {
	if operationID == 0 {
		return 0, false, false
	}
	var pin struct {
		VenueLatitude  *float64
		VenueLongitude *float64
		VenueRadiusM   *uint
	}
	if err := db.Table("operations").
		Select("venue_latitude, venue_longitude, venue_radius_m").
		Where("id = ?", operationID).Scan(&pin).Error; err != nil {
		return 0, false, false
	}
	if pin.VenueLatitude == nil || pin.VenueLongitude == nil {
		return 0, false, false
	}
	radius := float64(operationsModel.DefaultVenueRadiusM)
	if pin.VenueRadiusM != nil {
		radius = float64(*pin.VenueRadiusM)
	}
	meters = geo.HaversineMeters(*pin.VenueLatitude, *pin.VenueLongitude, lat, lng)
	return math.Round(meters), meters > radius, true
}

func viewsQuery(db *gorm.DB) *gorm.DB {
	return db.Table("attendances").
		Select("attendances.*, users.firstname AS firstname, users.lastname AS lastname, COALESCE(operations.name, '') AS operation_name, operations.venue_radius_m AS venue_radius_m").
		Joins("JOIN users ON users.id = attendances.user_id").
		Joins("LEFT JOIN operations ON operations.id = attendances.operation_id")
}

func viewOne(db *gorm.DB, id uint) (model.View, error) {
	var v model.View
	if err := viewsQuery(db).Where("attendances.id = ?", id).Scan(&v).Error; err != nil {
		return v, exception.HandleDBError(err)
	}
	return v, nil
}

// CheckIn records the person arriving: time, position and address. One per
// person per operation per day.
func CheckIn(actor userModel.Users, req model.CheckRequest) (model.View, error) {
	if err := req.Validate(); err != nil {
		return model.View{}, err
	}
	db := database.GetDB()
	opID, err := pickOperation(db, actor, req.OperationId)
	if err != nil {
		return model.View{}, err
	}
	now := time.Now()
	day := model.DayKey(now)

	// One check-in per person per operation, whichever day of the operation it is made on (the date
	// and time are saved on it). Someone on no operation (Admin, M&E) still checks in once a day.
	var existing int64
	dup := db.Model(&model.Attendance{}).Where("user_id = ? AND operation_id = ?", actor.ID, opID)
	if opID == 0 {
		dup = dup.Where("day = ?", day)
	}
	if err := dup.Count(&existing).Error; err != nil {
		return model.View{}, exception.HandleDBError(err)
	}
	if existing > 0 {
		return model.View{}, errors.New("you have already checked in for this operation")
	}

	device, gerr := guardCheck(db, actor, opID, "in", req)
	if gerr != nil {
		return model.View{}, gerr
	}

	rec := model.Attendance{
		UserId:       actor.ID,
		OperationId:  opID,
		Day:          day,
		CheckedInAt:  now,
		InLatitude:   req.Latitude,
		InLongitude:  req.Longitude,
		InAddress:    trim(req.Address, 255),
		MockLocation: req.MockLocation,
		DeviceId:     device,
	}
	if meters, outside, ok := venueDistance(db, opID, req.Latitude, req.Longitude); ok {
		rec.InDistanceM = &meters
		rec.InOutsideVenue = outside
	}
	if err := db.Create(&rec).Error; err != nil {
		// A double tap can race past the count above; the unique index is the
		// real guard.
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") || strings.Contains(strings.ToLower(err.Error()), "unique") {
			return model.View{}, errors.New("you have already checked in for this operation")
		}
		return model.View{}, exception.HandleDBError(err)
	}
	return viewOne(db, rec.ID)
}

// CheckOut records the person leaving: time, position and address, and the
// hours between the two.
func CheckOut(actor userModel.Users, req model.CheckRequest) (model.View, error) {
	if err := req.Validate(); err != nil {
		return model.View{}, err
	}
	db := database.GetDB()

	// The check-in to close is the person's one open check-in on the operation: on a running operation it
	// stays open for as long as the operation runs (day 2, day 3...); otherwise a shift that ended in the
	// last 36 hours can still be closed.
	q := db.Where("user_id = ? AND checked_out_at IS NULL AND (checked_in_at >= ? OR operation_id IN (SELECT id FROM operations WHERE status = ?))",
		actor.ID, time.Now().Add(-openCheckInWindow), operationActive)
	if req.OperationId != 0 {
		q = q.Where("operation_id = ?", req.OperationId)
	}
	var rec model.Attendance
	if err := q.Order("checked_in_at DESC").First(&rec).Error; err != nil {
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return model.View{}, exception.HandleDBError(err)
		}
		var done int64
		dq := db.Model(&model.Attendance{}).Where("user_id = ? AND checked_out_at IS NOT NULL AND (checked_out_at >= ? OR operation_id IN (SELECT id FROM operations WHERE status = ?))",
			actor.ID, time.Now().Add(-openCheckInWindow), operationActive)
		if req.OperationId != 0 {
			dq = dq.Where("operation_id = ?", req.OperationId)
		}
		dq.Count(&done)
		if done > 0 {
			return model.View{}, errors.New("you have already checked out for this operation")
		}
		return model.View{}, errors.New("you have not checked in for this operation")
	}
	opID := rec.OperationId

	if _, gerr := guardCheck(db, actor, opID, "out", req); gerr != nil {
		return model.View{}, gerr
	}

	now := time.Now()
	lat, lng := req.Latitude, req.Longitude
	rec.CheckedOutAt = &now
	rec.OutLatitude = &lat
	rec.OutLongitude = &lng
	rec.OutAddress = trim(req.Address, 255)
	if meters, outside, ok := venueDistance(db, opID, lat, lng); ok {
		rec.OutDistanceM = &meters
		rec.OutOutsideVenue = outside
	}
	rec.HoursWorked = roundHours(now.Sub(rec.CheckedInAt).Hours())
	if req.MockLocation {
		rec.MockLocation = true
	}
	if err := db.Save(&rec).Error; err != nil {
		return model.View{}, exception.HandleDBError(err)
	}
	return viewOne(db, rec.ID)
}

// GetMyStatus is what the Check In card shows: which operations the person can
// check in to, and what they have already done today.
func GetMyStatus(actor userModel.Users) (model.MyStatus, error) {
	db := database.GetDB()
	ops, err := candidateOperations(db, actor)
	if err != nil {
		return model.MyStatus{}, err
	}
	day := model.DayKey(time.Now())
	var records []model.View
	// The person's check-in for each running operation (made on any day of it), and, for someone on no
	// operation, today's.
	if err := viewsQuery(db).
		Where("attendances.user_id = ? AND (attendances.operation_id IN (SELECT id FROM operations WHERE status = ?) OR (attendances.operation_id = 0 AND attendances.day = ?))", actor.ID, operationActive, day).
		Order("attendances.checked_in_at").
		Scan(&records).Error; err != nil {
		return model.MyStatus{}, exception.HandleDBError(err)
	}
	if ops == nil {
		ops = []model.OperationRef{}
	}
	if records == nil {
		records = []model.View{}
	}
	return model.MyStatus{Day: day, Operations: ops, Records: records, CanSeeList: CanSeeCheckInList(actor)}, nil
}

// CandidateOperations and PickOperation are shared with the other "report from
// the field" features (routine checks) so they all decide "which operation is
// this for" the same way.
func CandidateOperations(actor userModel.Users) ([]model.OperationRef, error) {
	return candidateOperations(database.GetDB(), actor)
}

func PickOperation(actor userModel.Users, asked uint) (uint, error) {
	return pickOperation(database.GetDB(), actor, asked)
}

// VisibleTo narrows a query to the rows the person may see, by the columns that
// hold the author and the operation:
//   - Admin and M&E: everything;
//   - Gideon: rows on the operations they command, plus their own and their team's;
//   - anyone else: their own and their teammates' (same operation and role), or,
//     with wholeOperation, everybody on the same running operation (owner decision
//     2026-10-05, used where a position is shown: everybody on an operation can see
//     where everybody else on it is). Routine checks stay team-only.
func VisibleTo(actor userModel.Users, q *gorm.DB, userCol, opCol string, wholeOperation bool) (*gorm.DB, error) {
	if seesEveryone(actor) {
		return q, nil
	}
	var teammateIDs []uint
	if wholeOperation {
		// The rest of the roster, whatever their role, and the operation's Gideon.
		if err := database.GetDB().Raw(`SELECT mb.user_id AS user_id
			FROM special_role_assignments mine
			JOIN operations o ON o.id = mine.operation_id AND o.status = ?
			JOIN special_role_assignments mb ON mb.operation_id = mine.operation_id
			WHERE mine.user_id = ?
			UNION
			SELECT o.gideon_id AS user_id
			FROM special_role_assignments mine
			JOIN operations o ON o.id = mine.operation_id AND o.status = ? AND o.gideon_id <> 0
			WHERE mine.user_id = ?`, operationActive, actor.ID, operationActive, actor.ID).Scan(&teammateIDs).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
	} else if err := database.GetDB().Raw(`SELECT DISTINCT mb.user_id
		FROM special_role_assignments mine
		JOIN operations o ON o.id = mine.operation_id AND o.status = ?
		JOIN special_role_assignments mb ON mb.operation_id = mine.operation_id AND mb.role = mine.role
		WHERE mine.user_id = ?`, operationActive, actor.ID).Scan(&teammateIDs).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	teammateIDs = append(teammateIDs, actor.ID)

	if userUsecase.CallerHasRole(actor, userModel.ROLE_GIDEON) {
		return q.Where(userCol+" IN ? OR "+opCol+" IN (SELECT id FROM operations WHERE gideon_id = ?)", teammateIDs, actor.ID), nil
	}
	return q.Where(userCol+" IN ?", teammateIDs), nil
}

// List returns the check-ins the person is allowed to see for one day (owner
// decision 2026-10-05: only Gideon, Admin, M&E and team leads see who checked in):
//   - Admin and M&E: everyone;
//   - Gideon: everyone on the operations they command, plus their own;
//   - team lead: their own team (same operation and role), plus their own;
//   - anyone else: only their own.
//
// operationID 0 means all of the visible operations. day "" means BY OPERATION: the check-ins on the
// running operations (or, with an operation chosen, every check-in on that operation), whichever
// day each was made; a day (2026-10-05) lists what was checked in on that calendar day instead.
func List(actor userModel.Users, operationID uint, day string) ([]model.View, error) {
	db := database.GetDB()
	var q *gorm.DB
	if day == "" {
		q = viewsQuery(db)
		if operationID != 0 {
			q = q.Where("attendances.operation_id = ?", operationID)
		} else {
			q = q.Where("(attendances.operation_id IN (SELECT id FROM operations WHERE status = ?) OR (attendances.operation_id = 0 AND attendances.day = ?))",
				operationActive, model.DayKey(time.Now()))
		}
	} else {
		if _, err := time.Parse("2006-01-02", day); err != nil {
			return nil, fmt.Errorf("day must look like 2026-10-05")
		}
		q = viewsQuery(db).Where("attendances.day = ?", day)
		if operationID != 0 {
			q = q.Where("attendances.operation_id = ?", operationID)
		}
	}
	q = visibleCheckIns(actor, q)

	var views []model.View
	if err := q.Order("attendances.checked_in_at").Scan(&views).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if views == nil {
		views = []model.View{}
	}
	online := presenceUsecase.OnlineSet()
	for i := range views {
		views[i].Online = online[views[i].UserId]
	}
	return views, nil
}

func trim(s string, max int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > max {
		return string(r[:max])
	}
	return s
}

func roundHours(h float64) float64 {
	return float64(int(h*100+0.5)) / 100
}

// visibleCheckIns narrows a check-in query to what the person may see.
func visibleCheckIns(actor userModel.Users, q *gorm.DB) *gorm.DB {
	if seesEveryone(actor) {
		return q
	}
	return q.Where(`(
			attendances.user_id = ?
			OR attendances.operation_id IN (SELECT id FROM operations WHERE gideon_id = ?)
			OR EXISTS (SELECT 1 FROM special_role_assignments mine
				JOIN special_role_assignments mb ON mb.operation_id = mine.operation_id AND mb.role = mine.role
				WHERE mine.user_id = ? AND mine.is_lead = true
				AND mine.operation_id = attendances.operation_id AND mb.user_id = attendances.user_id)
		)`, actor.ID, actor.ID, actor.ID)
}

// CanSeeCheckInList: Admin, M&E, a Gideon of a running operation, or a team lead
// on a running operation may open the "who has checked in" list.
func CanSeeCheckInList(actor userModel.Users) bool {
	if seesEveryone(actor) {
		return true
	}
	// Wearing a hat (Assistant, Guide, Tutor): command of an operation counts only in the Gideon hat, and a team
	// lead standing only in the hat of the role that is led. Nothing counts in any other hat.
	if !actor.RosterApplies() {
		return false
	}
	var n int64
	if actor.GideonApplies() {
		database.GetDB().Raw(`SELECT COUNT(*) FROM operations WHERE status = ? AND gideon_id = ?`, operationActive, actor.ID).Scan(&n)
		if n > 0 {
			return true
		}
	}
	lead := database.GetDB().Table("special_role_assignments AS a").
		Joins("JOIN operations o ON o.id = a.operation_id AND o.status = ?", operationActive).
		Where("a.user_id = ? AND a.is_lead = ?", actor.ID, true)
	if actor.ActingRole != "" {
		lead = lead.Where("a.role = ?", string(actor.ActingRole))
	}
	lead.Count(&n)
	return n > 0
}

// CheckInDetailsVisible says whether the person may see that someone checked in
// on an operation (and when, and how far from the venue): Admin and M&E, that
// operation's Gideon, the person's own team lead, and the person themselves.
func CheckInDetailsVisible(actor userModel.Users, subjectUserID uint, subjectRole string, opGideonID uint, led map[string]bool) bool {
	if seesEveryone(actor) || actor.ID == subjectUserID || (opGideonID != 0 && opGideonID == actor.ID) {
		return true
	}
	return led[subjectRole]
}