// Package dbmigrate reports table-building results. Every module builds its own
// tables at start-up with GORM's AutoMigrate, and the result used to be thrown
// away, so a table that failed to build left a half-built system with no warning.
// Check logs each failure loudly (with where it happened) and remembers it, and
// Summary prints one line at the end of start-up.
package dbmigrate

import (
	"fmt"
	"log"
	"path/filepath"
	"runtime"
	"sync"

	"gorm.io/gorm"
)

var (
	mu       sync.Mutex
	failures []string
	checked  int
)

// Check is wrapped around a migration call: dbmigrate.Check(db.AutoMigrate(&X{})).
// It never stops the server (one failed table must not take a live system down),
// but the failure is impossible to miss in the log.
func Check(err error) {
	mu.Lock()
	defer mu.Unlock()
	checked++
	if err == nil {
		return
	}
	where := "unknown place"
	if _, file, line, ok := runtime.Caller(1); ok {
		where = fmt.Sprintf("%s:%d", filepath.Base(file), line)
	}
	msg := fmt.Sprintf("%s: %v", where, err)
	failures = append(failures, msg)
	log.Printf("MIGRATION FAILED (%s)", msg)
}

// Tolerant builds one table, and if that fails because a foreign-key constraint
// cannot be added (leftover rows pointing at records that no longer exist - the
// live system has a few), builds it again WITHOUT constraints so the columns and
// indexes still arrive. A failed constraint used to abort the whole table, which
// left it without its newest columns ("Unknown column 'name'"). The missing
// constraint is the same state the table was already in, so nothing gets worse;
// the first failure is still logged. Only call this during start-up, before the
// server takes requests: it flips a setting shared by the whole connection.
func Tolerant(db *gorm.DB, model interface{}) error {
	err := db.AutoMigrate(model)
	if err == nil {
		return nil
	}
	log.Printf("migration of %T hit a problem, retrying without foreign-key constraints: %v", model, err)
	previous := db.Config.DisableForeignKeyConstraintWhenMigrating
	db.Config.DisableForeignKeyConstraintWhenMigrating = true
	defer func() { db.Config.DisableForeignKeyConstraintWhenMigrating = previous }()
	return db.AutoMigrate(model)
}

// Summary logs how many table-building steps ran and how many failed, and
// returns the failures (empty when all is well).
func Summary() []string {
	mu.Lock()
	defer mu.Unlock()
	out := append([]string(nil), failures...)
	if len(out) == 0 {
		log.Printf("Database check: %d table-building steps ran, none failed.", checked)
		return out
	}
	log.Printf("DATABASE PROBLEM: %d of %d table-building steps FAILED. The system may be half-built; see the MIGRATION FAILED lines above.", len(out), checked)
	return out
}

// reset is for tests.
func reset() {
	mu.Lock()
	defer mu.Unlock()
	failures, checked = nil, 0
}
