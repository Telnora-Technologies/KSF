package cmd

import (
	"log"
	"time"

	attendanceUsecase "github.com/ksf-service/pkg/attendance/usecase"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	incidentUsecase "github.com/ksf-service/pkg/incident/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	operationsUsecase "github.com/ksf-service/pkg/operations/usecase"
	financeUsecase "github.com/ksf-service/pkg/finance/usecase"
	findingsUsecase "github.com/ksf-service/pkg/findings/usecase"
	secretariatUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	ruleEngineUsecase "github.com/ksf-service/pkg/rule_engine/usecase"
	shiftsUsecase "github.com/ksf-service/pkg/shifts/usecase"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/safego"
)

const (
	// The findings watcher (see StartFindingsScheduler).
	findingsCheckInterval = 5 * time.Minute
	findingsFirstRunDelay = 2 * time.Minute

	shiftReminderCheckInterval = 5 * time.Minute
	shiftReminderWindow        = 30 * time.Minute

	// Missed check-in and GPS anomaly are the Rule Engine's two time-based
	// condition types - previously only ever (re-)evaluated as a side effect
	// of someone filing an unrelated incident report, so they went silent on
	// any quiet day. Same cadence as the shift-reminder check above, since a
	// missed check-in is exactly as time-sensitive.
	ruleEngineCheckInterval = 5 * time.Minute

	// A day boundary, not an urgent event — checking hourly is more than
	// responsive enough for a status that only changes with the calendar
	// date, unlike the 5-minute shift-reminder check above.
	operationCompletionCheckInterval = 1 * time.Hour

	// E2b: the GPS "History" replay trail (location_histories) is kept this
	// long; older rows are removed. A day boundary, same reasoning as the
	// operation-completion check above — no need to check more than once a day.
	locationHistoryCheckInterval = 24 * time.Hour
	locationHistoryRetentionDays = 90

	// E5: READ notifications are kept this long before being cleared - an
	// unread one is never touched no matter how old (see
	// PruneOldNotifications). Same day-boundary reasoning as above.
	notificationCheckInterval = 24 * time.Hour
	notificationRetentionDays = 90

	// E5: incidents are NEVER deleted (they're the real operational record
	// of what happened) - this only moves old ones out of the default
	// active view once the operation they belong to has been over a long
	// time, so Admin/M&E's day-to-day list stays a manageable, currently-
	// relevant size. Archived incidents are still fully there and still
	// reachable, just not in the default view. Same day-boundary cadence.
	incidentArchiveCheckInterval = 24 * time.Hour
	incidentArchiveAfterDays     = 365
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
			findingsUsecase.Beat("shift_reminder", 300)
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
		// G1: this used to read raw time.RFC3339 (e.g. "2026-09-24T09:00:00Z"),
		// which reads like debug output rather than a shift time a person can
		// glance at on their phone.
		notificationsUsecase.CreateNotification(
			*shift.AssignedPersonnelId, notificationsModel.NotifShiftReminder,
			"Upcoming shift reminder",
			"Your shift starts at "+shift.StartTime.Format("2006-01-02 15:04"),
			"shift", &shiftId,
		)
	}
}

// StartRuleEngineScheduler runs an in-process ticker that evaluates the Rule
// Engine's time-based triggers (missed check-in, GPS anomaly) on their own
// schedule, independent of incident filing - see ProcessTimeBasedRules for
// why that independence matters.
func StartRuleEngineScheduler() {
	go func() {
		defer safego.Recover("cmd.StartRuleEngineScheduler")

		ticker := time.NewTicker(ruleEngineCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("rule engine time-based check", ruleEngineUsecase.ProcessTimeBasedRules)
			findingsUsecase.Beat("rule_engine", 300)
		}
	}()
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
			findingsUsecase.Beat("operation_completion", 3600)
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
	// Same hourly round: take back any field role (QRF, Crowd Control, etc.)
	// that's sitting as a standing grant instead of coming from a live roster
	// assignment - none of those are ever supposed to be permanent.
	runFieldRoleReconcile()
	// Same hourly round: erase temp passwords of imports nobody came back for.
	if n := bulkjobUsecase.ScrubUnclaimedTempPasswords(); n > 0 {
		log.Printf("bulk import: erased the unclaimed temp passwords of %d finished import(s)\n", n)
	}
}

// StartLocationHistoryScheduler runs an in-process ticker that deletes
// location_histories rows older than locationHistoryRetentionDays (E2b) -
// the backstop half of E2b's fix; the other half (only recording a row on
// real movement in the first place) lives in AddOrUpdateAddress.
func StartLocationHistoryScheduler() {
	go func() {
		defer safego.Recover("cmd.StartLocationHistoryScheduler")

		// Once at start-up too, same reasoning as the operation-completion
		// scheduler — don't wait a full day for the first sweep after a
		// fresh deploy or restart.
		safego.Run("location history prune (start-up)", runLocationHistoryPrune)
		ticker := time.NewTicker(locationHistoryCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("location history prune", runLocationHistoryPrune)
			findingsUsecase.Beat("location_history_prune", 86400)
		}
	}()
}

func runLocationHistoryPrune() {
	removed, err := userUsecase.PruneOldLocationHistory(locationHistoryRetentionDays)
	if err != nil {
		log.Println("location history scheduler: error pruning old rows:", err)
		return
	}
	if removed > 0 {
		log.Printf("location history scheduler: removed %d row(s) older than %d days\n", removed, locationHistoryRetentionDays)
	}
}

// StartNotificationRetentionScheduler runs an in-process ticker that deletes
// READ notifications older than notificationRetentionDays (E5) - unread ones
// are never touched regardless of age.
func StartNotificationRetentionScheduler() {
	go func() {
		defer safego.Recover("cmd.StartNotificationRetentionScheduler")

		safego.Run("notification prune (start-up)", runNotificationPrune)
		ticker := time.NewTicker(notificationCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("notification prune", runNotificationPrune)
			findingsUsecase.Beat("notification_prune", 86400)
		}
	}()
}

func runNotificationPrune() {
	removed, err := notificationsUsecase.PruneOldNotifications(notificationRetentionDays)
	if err != nil {
		log.Println("notification scheduler: error pruning old notifications:", err)
		return
	}
	if removed > 0 {
		log.Printf("notification scheduler: removed %d read notification(s) older than %d days\n", removed, notificationRetentionDays)
	}
}

// StartIncidentArchiveScheduler runs an in-process ticker that ARCHIVES
// (never deletes - see incidentArchiveAfterDays' own comment) old incidents
// whose operation ended long ago, so Admin/M&E's default incidents view
// doesn't keep growing with every operation the organisation has ever run.
func StartIncidentArchiveScheduler() {
	go func() {
		defer safego.Recover("cmd.StartIncidentArchiveScheduler")

		safego.Run("incident archive (start-up)", runIncidentArchive)
		ticker := time.NewTicker(incidentArchiveCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("incident archive", runIncidentArchive)
			findingsUsecase.Beat("incident_archive", 86400)
		}
	}()
}

func runIncidentArchive() {
	archived, err := incidentUsecase.ArchiveOldIncidents(incidentArchiveAfterDays)
	if err != nil {
		log.Println("incident archive scheduler: error archiving old incidents:", err)
		return
	}
	if archived > 0 {
		log.Printf("incident archive scheduler: archived %d incident(s) from operations that ended over %d days ago\n", archived, incidentArchiveAfterDays)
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

// runFieldRoleReconcile takes back any standing (non-roster) grant of a
// RosterGrantedRoles role (see userUsecase.ReconcileFieldRoles).
func runFieldRoleReconcile() {
	revoked, err := userUsecase.ReconcileFieldRoles()
	if err != nil {
		log.Println("field role reconcile: error:", err)
		return
	}
	if revoked > 0 {
		log.Printf("field role reconcile: took back %d standing field-role grant(s) that weren't backed by a live roster assignment\n", revoked)
	}
}

// StartGoneQuietScheduler runs an in-process ticker, once a minute, that tells
// the people above a checked-in person when their phone has sent nothing for
// 15 minutes (see attendanceUsecase.CheckGoneQuiet).
func StartGoneQuietScheduler() {
	go func() {
		defer safego.Recover("cmd.StartGoneQuietScheduler")
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("gone quiet check", attendanceUsecase.CheckGoneQuiet)
			findingsUsecase.Beat("gone_quiet", 60)
		}
	}()
}
// StartOperationStartScheduler runs once a minute: it starts every scheduled operation whose
// start time (Nigerian time) has come, and reminds the roster and Gideon about an hour ahead.
// Also once at start-up, so an operation whose start passed while the server was off starts
// straight away.
func StartOperationStartScheduler() {
	go func() {
		defer safego.Recover("cmd.StartOperationStartScheduler")
		safego.Run("operation start check (start-up)", runOperationStartCheck)
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("operation start check", runOperationStartCheck)
			findingsUsecase.Beat("operation_start", 60)
		}
	}()
}

// StartSecretariatScheduler runs every ten minutes: meeting reminders (one hour ahead), the action chase
// (nudge, overdue, then the Admin) and overdue replies in the correspondence register.
func StartSecretariatScheduler() {
	go func() {
		defer safego.Recover("cmd.StartSecretariatScheduler")
		ticker := time.NewTicker(10 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("secretariat chase", secretariatUsecase.RunAll)
			findingsUsecase.Beat("secretariat", 600)
		}
	}()
}

// StartFindingsScheduler runs every five minutes (and once shortly after start-up, so the watch begins at once but
// after the other jobs have had their first round): it looks for problems the Admin should know about and tells
// them once (see pkg/findings). Read-only on everything except its own tables and the notifications.
func StartFindingsScheduler() {
	go func() {
		defer safego.Recover("cmd.StartFindingsScheduler")
		first := time.NewTimer(findingsFirstRunDelay)
		defer first.Stop()
		<-first.C
		safego.Run("findings check (start-up)", findingsUsecase.RunScheduled)
		safego.Run("findings morning summary (start-up)", findingsUsecase.RunMorningScheduled)
		ticker := time.NewTicker(findingsCheckInterval)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("findings check", findingsUsecase.RunScheduled)
			safego.Run("findings morning summary", findingsUsecase.RunMorningScheduled)
		}
	}()
}

func runOperationStartCheck() {
	started, err := operationsUsecase.ActivateDueOperations()
	if err != nil {
		log.Println("operation start scheduler: error starting due operations:", err)
	} else if len(started) > 0 {
		log.Printf("operation start scheduler: started %d scheduled operation(s)\n", len(started))
	}
	if n, err := operationsUsecase.RemindUpcomingOperations(); err != nil {
		log.Println("operation start scheduler: error sending reminders:", err)
	} else if n > 0 {
		log.Printf("operation start scheduler: reminded about %d operation(s) starting soon\n", n)
	}
}
// StartFinanceScheduler runs the Steward's private Finance job every 30 minutes: the smart checks, the advance
// reminders and, once a day after 07:00 Nigerian time, the private digest to the Finance holders (no amounts in any
// text). It writes only to Finance's own tables and the holders' and recipients' notifications - never the shared
// job heartbeat or findings tables the Admin can see.
func StartFinanceScheduler() {
	go func() {
		defer safego.Recover("cmd.StartFinanceScheduler")
		first := time.NewTimer(3 * time.Minute)
		defer first.Stop()
		<-first.C
		safego.Run("finance round (start-up)", financeUsecase.RunScheduledJobs)
		ticker := time.NewTicker(30 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			safego.Run("finance round", financeUsecase.RunScheduledJobs)
		}
	}()
}
