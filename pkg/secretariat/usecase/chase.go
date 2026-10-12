package usecase

import "time"

// RunAll is what the scheduler runs every ten minutes: meeting reminders, the action chase, and overdue replies.
func RunAll() {
	RemindMeetings()
	RunChase()
	chaseRegister(time.Now())
	weeklyDigest(time.Now())
}
