// Package migrations is the new, real, versioned mechanism for the one kind
// of database change AutoMigrate can never do safely: dropping a column,
// renaming one, or a one-time data fix. Every OTHER package still builds its
// own tables/columns exactly as before, via GORM's AutoMigrate
// (utils/dbmigrate wraps that, unchanged) — this package is not a
// replacement for that, only a new, additional safety net for the risky 10%
// AutoMigrate can't cover (A22b).
//
// Each entry here is a permanent, numbered step: once it has run against a
// database, it's recorded (in a "migrations" table gormigrate creates and
// manages) and never runs again. Add new steps by appending to the
// Migrations slice below — never edit or remove an existing entry once it
// has shipped, same rule as any other real migration history.
package migrations

import (
	"log"

	"github.com/go-gormigrate/gormigrate/v2"
	"gorm.io/gorm"
)

// Migrations is the ordered, permanent history of every step. Append-only.
var Migrations = []*gormigrate.Migration{
	{
		// A22b's first real migration: formally retires the stale, unused
		// NOT NULL `workforce_branch` column on `workforces` that A17d found
		// (not part of the current model at all, and AutoMigrate can never
		// drop a column on its own). Safe to run anywhere: a no-op wherever
		// the column is already gone (confirmed already true on this
		// machine), a real, one-time drop wherever it still lingers.
		ID: "20260926000001_drop_stale_workforce_branch_column",
		Migrate: func(tx *gorm.DB) error {
			if !tx.Migrator().HasColumn("workforces", "workforce_branch") {
				return nil
			}
			log.Println("migrations: dropping stale column workforces.workforce_branch")
			return tx.Migrator().DropColumn("workforces", "workforce_branch")
		},
		// No rollback: the column's own original type/default was already
		// unknown/unused (that's the whole reason it was stale), so there is
		// nothing genuine to restore — recreating a column with made-up
		// specifics would be dishonest, not a real rollback.
		Rollback: nil,
	},
}

// RunMigrations applies every migration in Migrations that hasn't already run
// against db. Called once at server start, after every package's own
// AutoMigrate has already run (see main.go) — so anything a migration here
// might depend on (a column AutoMigrate just added) is guaranteed to already
// exist. Named RunMigrations, not the more obvious "Run" — a bare "Run"
// collided by name with pkg/chat/websocket's (*Hub).Run and confused
// utils/safego's guard test, which resolves a `go X.Method()` call by name
// alone with no type information (see A13b).
func RunMigrations(db *gorm.DB) error {
	m := gormigrate.New(db, gormigrate.DefaultOptions, Migrations)
	if err := m.Migrate(); err != nil {
		return err
	}
	log.Printf("migrations: %d versioned migration(s) checked, database up to date", len(Migrations))
	return nil
}
