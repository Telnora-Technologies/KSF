package usecase

// Scheduled operations: an operation whose start (date + start time, in Nigerian time) is still
// in the future is created as `scheduled`. It can be prepared (roster, Gideon, edits) but nothing
// of the running operation is open yet. A once-a-minute job (cmd/scheduler.go) turns it `active`
// when its start time arrives, and reminds the roster and Gideon about an hour before.
//
// The START is read in Nigerian time (WAT), which is what the person typing it means. The END
// is deliberately unchanged (still read the old way, see operationEndMoment): the owner chose not
// to move when running operations end.

import (
	"fmt"
	"log"
	"time"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm/clause"
)

// reminderLead is how long before the start the roster and Gideon get a reminder.
const reminderLead = time.Hour

// operationStartMoment is the instant op is due to start: its event date and start time read in
// Nigerian time. A blank start time means the start of that day. ok is false when the date is
// not a real date.
func operationStartMoment(op model.Operations) (time.Time, bool) {
	clock := op.StartTime
	if clock == "" {
		clock = "00:00"
	}
	t, err := time.ParseInLocation("2006-01-02 15:04", op.EventDate+" "+clock, timeutil.WAT)
	if err != nil {
		return time.Time{}, false
	}
	return t, true
}

// startsLater reports whether op's start is still in the future at now.
func startsLater(op model.Operations, now time.Time) bool {
	start, ok := operationStartMoment(op)
	return ok && start.After(now)
}

// startText writes a start moment the way people say it, in Nigerian time.
func startText(op model.Operations) string {
	start, ok := operationStartMoment(op)
	if !ok {
		return op.EventDate
	}
	return start.In(timeutil.WAT).Format("Mon 2 Jan, 3:04 pm")
}

func notifyRosterAndGideon(op model.Operations, title, body string) {
	opID := op.ID
	for _, uid := range rosterUserIds(op.ID, op.GideonId) {
		notificationsUsecase.CreateNotification(uid, notificationsModel.NotifOperationalUpdate, title, body, "operation", &opID)
	}
	if op.GideonId != 0 {
		notificationsUsecase.CreateNotification(op.GideonId, notificationsModel.NotifOperationalUpdate, title, body, "operation", &opID)
	}
}

// activateScheduled turns a scheduled operation active. It reports false when someone else got
// there first (the operation is no longer scheduled), so a double run never double-notifies.
func activateScheduled(op model.Operations) bool {
	db := database.GetDB()
	res := db.Model(&model.Operations{}).
		Where("id = ? AND status = ?", op.ID, model.OperationStatusScheduled).
		Update("status", model.OperationStatusActive)
	if res.Error != nil {
		log.Println("activateScheduled: could not start operation", op.ID, ":", res.Error)
		return false
	}
	if res.RowsAffected == 0 {
		return false
	}
	if op.GideonId != 0 {
		syncGideonRoleGrant(op.GideonId)
	}
	notifyRosterAndGideon(op, "Operation started", fmt.Sprintf("Operation \"%s\" has started. Check in now.", op.Name))
	return true
}

// ActivateDueOperations starts every scheduled operation whose start time has come.
func ActivateDueOperations() ([]model.Operations, error) {
	db := database.GetDB()
	now := time.Now()
	var scheduled []model.Operations
	if err := db.Where("status = ?", model.OperationStatusScheduled).Find(&scheduled).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	var started []model.Operations
	for _, op := range scheduled {
		start, ok := operationStartMoment(op)
		if !ok || start.After(now) {
			continue
		}
		if activateScheduled(op) {
			op.Status = model.OperationStatusActive
			started = append(started, op)
		}
	}
	return started, nil
}

// RemindUpcomingOperations tells the roster and Gideon, once, that a scheduled operation starts
// within the next hour. Returns how many operations were reminded about.
func RemindUpcomingOperations() (int, error) {
	db := database.GetDB()
	now := time.Now()
	var scheduled []model.Operations
	if err := db.Where("status = ? AND start_reminder_sent = ?", model.OperationStatusScheduled, false).Find(&scheduled).Error; err != nil {
		return 0, exception.HandleDBError(err)
	}
	reminded := 0
	for _, op := range scheduled {
		start, ok := operationStartMoment(op)
		if !ok || !start.After(now) || start.Sub(now) > reminderLead {
			continue
		}
		res := db.Model(&model.Operations{}).
			Where("id = ? AND start_reminder_sent = ?", op.ID, false).
			Update("start_reminder_sent", true)
		if res.Error != nil || res.RowsAffected == 0 {
			continue
		}
		mins := int(start.Sub(now).Minutes()) + 1
		unit := "minutes"
		if mins == 1 {
			unit = "minute"
		}
		notifyRosterAndGideon(op, "Operation starting soon",
			fmt.Sprintf("Operation \"%s\" starts in about %d %s (%s).", op.Name, mins, unit, startText(op)))
		reminded++
	}
	return reminded, nil
}

// StartOperationNow lets Admin start a scheduled operation before its time.
func StartOperationNow(operationID uint, actor userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	var op model.Operations
	if err := db.Preload(clause.Associations).First(&op, operationID).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if op.Status != model.OperationStatusScheduled {
		return model.Operations{}, fmt.Errorf("this operation is not scheduled, so there is nothing to start")
	}
	if !activateScheduled(op) {
		return model.Operations{}, fmt.Errorf("this operation was already started")
	}
	userrepo.UpdateAuditLog(actor, "operation", "admin started operation now: "+op.Name)
	op.Status = model.OperationStatusActive
	return op, nil
}

// operationDaysOverlap reports whether two operations run on at least one common calendar day
// (event date through end date, or the event date alone). Used so a Gideon is not named
// commander of two scheduled operations that would run at the same time.
func operationDaysOverlap(a, b model.Operations) bool {
	lastDay := func(op model.Operations) string {
		if op.EndDate != nil && *op.EndDate != "" && *op.EndDate > op.EventDate {
			return *op.EndDate
		}
		return op.EventDate
	}
	return a.EventDate <= lastDay(b) && b.EventDate <= lastDay(a)
}

// WillBeScheduled reports whether an operation with this date and start time would be created
// as scheduled (its start is still in the future, Nigerian time) rather than start right away.
func WillBeScheduled(eventDate, startTime string) bool {
	return startsLater(model.Operations{EventDate: eventDate, StartTime: startTime}, time.Now())
}

// StartText is op's start as people say it ("Mon 12 Oct, 9:00 am"), in Nigerian time.
func StartText(op model.Operations) string { return startText(op) }

// StartMoment is the instant op is due to start (its date and start time, Nigerian time).
func StartMoment(op model.Operations) (time.Time, bool) { return operationStartMoment(op) }