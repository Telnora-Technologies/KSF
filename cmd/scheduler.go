package cmd

import (
	"log"
	"time"

	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	operationsUsecase "github.com/ksf-service/pkg/operations/usecase"
	shiftsUsecase "github.com/ksf-service/pkg/shifts/usecase"
	"github.com/ksf-service/utils/safego"
)

const (
	shiftReminderCheckInterval = 5 * time.Minute
	shiftReminderWindow        = 30 * time.Minute

	// A day boundary, not an urgent event — checking hourly is more than
	// responsive enough for a status that only changes with the calendar
	// date, unlike the 5-minute shift-reminder check above.
	operationCompletionCheckInterval = 1 * time.Hour
)

// StartShiftReminderScheduler runs an in-process ticker that notifies personnel
// of upcoming shifts ahead of their start time. No external cron/infra required.
func StartShiftReminderScheduler() {
	go func() {
		defer safego.Recover("cmd.StartShiftReminderScheduler")

		ticker := time.NewTicker(shiftReminderCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			// one bad round must not stop the next ones
			safego.Run("shift reminder check", runShiftReminderCheck)
		}
	}()
}

func runShiftReminderCheck() {
	shifts, err := shiftsUsecase.GetUpcomingShiftsNeedingReminder(shiftReminderWindow)
	if err != nil {
		log.Println("shift reminder scheduler: error fetching upcoming shifts:", err)
		return
	}

	for _, shift := range shifts {
		if shift.AssignedPersonnelId == nil {
			continue
		}
		shiftId := shift.ID
		alreadySent, err := notificationsUsecase.HasNotification(
			*shift.AssignedPersonnelId, notificationsModel.NotifShiftReminder, "shift", shiftId,
		)
		if err != nil {
			log.Println("shift reminder scheduler: error checking existing notification:", err)
			continue
		}
		if alreadySent {
			continue
		}
		notificationsUsecase.CreateNotification(
			*shift.AssignedPersonnelId, notificationsModel.NotifShiftReminder,
			"Upcoming shift reminder",
			"Your shift starts at "+shift.StartTime.Format(time.RFC3339),
			"shift", &shiftId,
		)
	}
}

// StartOperationCompletionScheduler runs an in-process ticker that moves
// operations from `active` to `completed` once their event date has passed.
// Previously nothing did this at all — an operation stayed `active` forever
// unless an Admin remembered to Archive it manually.
func StartOperationCompletionScheduler() {
	go func() {
		defer safego.Recover("cmd.StartOperationCompletionScheduler")

		// Once at start-up too (operations whose date passed while the server was
		// off end straight away, and leftover Gideon roles are cleaned up), not
		// an hour later.
		safego.Run("operation completion check (start-up)", runOperationCompletionCheck)
		ticker := time.NewTicker(operationCompletionCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			// one bad round must not stop the next ones
			safego.Run("operation completion check", runOperationCompletionCheck)
		}
	}()
}

func runOperationCompletionCheck() {
	completed, err := operationsUsecase.CompleteExpiredOperations()
	if err != nil {
		log.Println("operation completion scheduler: error completing expired operations:", err)
	} else if len(completed) > 0 {
		log.Printf("operation completion scheduler: marked %d operation(s) completed\n", len(completed))
	}
	// Whether or not the sweep above succeeded, keep the Gideon roles in line
	// with who really commands a running operation.
	runGideonReconcile()
	// Same hourly round: erase temp passwords of imports nobody came back for.
	if n := bulkjobUsecase.ScrubUnclaimedTempPasswords(); n > 0 {
		log.Printf("bulk import: erased the unclaimed temp passwords of %d finished import(s)\n", n)
	}
}

// runGideonReconcile gives the Gideon role only to people who command a running
// operation (see operationsUsecase.ReconcileGideonRoles).
func runGideonReconcile() {
	res, err := operationsUsecase.ReconcileGideonRoles()
	if err != nil {
		log.Println("gideon reconcile: error:", err)
		return
	}
	if res.GhostsCleared > 0 || res.Revoked > 0 || res.Granted > 0 {
		log.Printf("gideon reconcile: cleared %d ghost commander(s), took the Gideon role from %d person(s), granted it to %d\n",
			res.GhostsCleared, res.Revoked, res.Granted)
	}
}
