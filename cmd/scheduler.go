package cmd

import (
	"log"
	"time"

	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	shiftsUsecase "github.com/ksf-service/pkg/shifts/usecase"
)

const (
	shiftReminderCheckInterval = 5 * time.Minute
	shiftReminderWindow        = 30 * time.Minute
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
