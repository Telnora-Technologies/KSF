// Package timeutil holds the clock the organisation works to.
//
// The server itself runs on UTC and the database connection reads and writes times in the
// server's own zone, so the process-wide zone must not be changed (every stored time would
// shift). Anything written as TEXT for people to read, such as a note stamped "2026-10-09
// 23:54:01: ...", is stamped here instead, in Nigerian time (West Africa Time, UTC+1, no
// daylight saving).
package timeutil

import "time"

// WAT is West Africa Time (Nigeria): UTC+1 all year.
var WAT = time.FixedZone("WAT", 60*60)

// Stamp formats a moment in Nigerian time as "2006-01-02 15:04:05".
func Stamp(t time.Time) string { return t.In(WAT).Format("2006-01-02 15:04:05") }

// StampNow is the current moment, in Nigerian time, as note-stamp text.
func StampNow() string { return Stamp(time.Now()) }
