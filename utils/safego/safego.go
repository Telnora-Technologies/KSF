// Package safego protects the server from its own background jobs.
//
// An unexpected error (a panic) in an HTTP request is caught by negroni's
// Recovery middleware, but a panic in a goroutine the server started itself (a
// photo upload, an alert rule, a CSV import, a chat connection, a scheduled
// job...) is not caught by anything: Go ends the WHOLE process, signing every
// user out until someone restarts it. Every background goroutine therefore
// starts with `defer safego.Recover("name")`; TestEveryBackgroundJobIsProtected
// fails if one is ever added without it.
package safego

import (
	"log"
	"runtime/debug"

	"github.com/getsentry/sentry-go"
)

// Recover must be deferred at the very top of a background goroutine:
//
//	go func() {
//		defer safego.Recover("incident.uploadMedia")
//		...
//	}()
//
// If the job panics, that one job stops, the problem and its stack are written
// to the log and sent to Sentry, and the server keeps running.
func Recover(name string) {
	if r := recover(); r != nil {
		log.Printf("BACKGROUND JOB CRASHED (server keeps running): %s: %v\n%s", name, r, debug.Stack())
		sentry.CurrentHub().Recover(r)
	}
}

// Run calls fn and swallows (and reports) a panic from it. Used for one round of
// a repeating job, so a hiccup in one round does not stop the next.
func Run(name string, fn func()) {
	defer Recover(name)
	fn()
}
