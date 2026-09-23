package model

import (
	"strings"
	"testing"

	"gorm.io/driver/mysql"
	"gorm.io/gorm"
)

// The scope's SQL, without needing a database: DryRun only builds the statement.
func TestActiveAccountsScopeSQL(t *testing.T) {
	db, err := gorm.Open(mysql.New(mysql.Config{DSN: "u:p@tcp(127.0.0.1:1)/x", SkipInitializeWithVersion: true}),
		&gorm.Config{DryRun: true, DisableAutomaticPing: true})
	if err != nil {
		t.Skipf("cannot build a dry-run connection: %v", err)
	}
	var users []Users
	stmt := db.Scopes(ActiveAccounts).Find(&users).Statement
	sql := stmt.SQL.String()
	for _, want := range []string{"users.status IS NULL", "users.status = ''", "users.status = 'active'"} {
		if !strings.Contains(sql, want) {
			t.Errorf("scope SQL is missing %q: %s", want, sql)
		}
	}
	if strings.Contains(sql, "suspended") || strings.Contains(sql, "inactive") {
		t.Errorf("the scope must not name the refused statuses: %s", sql)
	}
}
