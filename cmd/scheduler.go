package cmd

import (
	"log"
	"time"

	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	operationsUsecase "github.com/ksf-service/pkg/operations/usecase"
	shiftsUsecase "github.com/ksf-service/pkg/shifts/usecase"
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
		ticker := time.NewTicker(shiftReminderCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			runShiftReminderCheck()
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
		ticker := time.NewTicker(operationCompletionCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			runOperationCompletionCheck()
		}
	}()
}

func runOperationCompletionCheck() {
	completed, err := operationsUsecase.CompleteExpiredOperations()
	if err != nil {
		log.Println("operation completion scheduler: error completing expired operations:", err)
		return
	}
	if len(completed) > 0 {
		log.Printf("operation completion scheduler: marked %d operation(s) completed\n", len(completed))
	}
}
