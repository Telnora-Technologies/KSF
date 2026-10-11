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
	{
		// Transport redesign (owner's "Reading 1"): transport roles become
		// permanent account roles AND stay on rosters; program access comes from
		// a program staff list. This copies what already exists so nobody loses
		// anything: every roster line holding a transport role also becomes a
		// permanent account role, and every program that was tied to an operation
		// gets its roster's transport people as staff. Nothing is deleted, and it
		// is safe to run on a database that has no such rows.
		ID: "20261006000001_transport_roles_permanent_and_program_staff",
		Migrate: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable("special_role_assignments") || !tx.Migrator().HasTable("roles") || !tx.Migrator().HasTable("user_roles") {
				return nil
			}
			roles := "'transport_lead','transport_dispatcher','transport_coordinator','transport_conductor'"
			if err := tx.Exec(`
				INSERT INTO user_roles (created_at, updated_at, role_id, user_id)
				SELECT DISTINCT NOW(), NOW(), r.id, sra.user_id
				FROM special_role_assignments sra
				JOIN roles r ON r.id = (SELECT MIN(id) FROM roles WHERE name = sra.role)
				WHERE sra.role IN (` + roles + `)
				  AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = sra.user_id AND ur.role_id = r.id)`).Error; err != nil {
				return err
			}
			if !tx.Migrator().HasTable("transport_program_staff") || !tx.Migrator().HasTable("transport_programs") {
				return nil
			}
			return tx.Exec(`
				INSERT IGNORE INTO transport_program_staff (created_at, program_id, user_id, role, added_by)
				SELECT DISTINCT NOW(), p.id, sra.user_id, sra.role, p.creator_id
				FROM transport_programs p
				JOIN special_role_assignments sra ON sra.operation_id = p.operation_id
				WHERE p.operation_id IS NOT NULL AND sra.role IN (` + roles + `)`).Error
		},
		Rollback: nil,
	},
	{
		// Workforce "region" leftover: databases built from the old SQL files still
		// have workforces.workforce_region_id, NOT NULL with a foreign key to the
		// retired work_force_regions table. The app no longer knows that column, so
		// every new workforce member is inserted with 0 there and the database
		// refuses it ("Error 1452 ... fk_workforces_work_force_region"). Same family
		// as the stale workforce_branch column dropped above. Nothing is deleted:
		// the foreign key is removed and the column made optional, so any value an
		// old row holds is kept. A no-op where the column does not exist.
		ID: "20261006000002_workforce_region_leftover_column",
		Migrate: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable("workforces") || !tx.Migrator().HasColumn("workforces", "workforce_region_id") {
				return nil
			}
			var fks []string
			if err := tx.Raw(`SELECT DISTINCT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'workforces'
				  AND COLUMN_NAME = 'workforce_region_id' AND REFERENCED_TABLE_NAME IS NOT NULL`).Scan(&fks).Error; err != nil {
				return err
			}
			for _, name := range fks {
				log.Printf("migrations: dropping foreign key %s on workforces.workforce_region_id", name)
				if err := tx.Exec("ALTER TABLE `workforces` DROP FOREIGN KEY `" + name + "`").Error; err != nil {
					return err
				}
			}
			log.Println("migrations: making workforces.workforce_region_id optional")
			return tx.Exec("ALTER TABLE `workforces` MODIFY COLUMN `workforce_region_id` BIGINT UNSIGNED NULL").Error
		},
		Rollback: nil,
	},
	{
		// Scheduled operations: operations.status was created as a fixed list
		// (enum 'active','completed','archived','cancelled') on databases built before
		// the model switched to plain text, so the new value 'scheduled' would be
		// refused. Make it plain text (same values, same default). Nothing is lost.
		// A no-op where the column is already text or does not exist.
		ID: "20261011000001_operations_status_allow_scheduled",
		Migrate: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable("operations") || !tx.Migrator().HasColumn("operations", "status") {
				return nil
			}
			var dataType string
			if err := tx.Raw(`SELECT DATA_TYPE FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'operations' AND COLUMN_NAME = 'status'`).Scan(&dataType).Error; err != nil {
				return err
			}
			if dataType != "enum" {
				return nil
			}
			log.Println("migrations: making operations.status plain text so 'scheduled' is allowed")
			return tx.Exec("ALTER TABLE `operations` MODIFY COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'active'").Error
		},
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
