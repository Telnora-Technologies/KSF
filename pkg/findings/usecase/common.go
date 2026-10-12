package usecase

// Findings common helpers: the database handle, the Admin lock, the audit trail and small text helpers.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func dbh() *gorm.DB { return database.GetDB() }

// WAT is Nigerian time, the clock the force works to.
var WAT = timeutil.WAT

func audit(actor userModel.Users, text string) { userrepo.UpdateAuditLog(actor, "findings", text) }

// requireAdmin: the actor must be an Admin with roles loaded. Checked again inside every use case function.
func requireAdmin(actor userModel.Users) error {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return errors.New("only the Admin can do that")
	}
	return nil
}

// adminIDs: every active Admin.
func adminIDs(db *gorm.DB) []uint {
	var ids []uint
	db.Raw(`SELECT DISTINCT u.id FROM users u
		JOIN user_roles ur ON ur.user_id = u.id
		JOIN roles r ON r.id = ur.role_id AND r.name = ?
		WHERE u.deleted_at IS NULL AND u.status = ?`, string(userModel.ROLE_ADMIN), userModel.USER_STATUS_ACTIVE).Scan(&ids)
	return ids
}

func personLabel(db *gorm.DB, id uint) string {
	if id == 0 {
		return ""
	}
	var u struct{ Firstname, Lastname string }
	db.Table("users").Select("firstname, lastname").Where("id = ?", id).Scan(&u)
	name := strings.TrimSpace(u.Firstname + " " + u.Lastname)
	if name == "" {
		return fmt.Sprintf("Person #%d", id)
	}
	return name
}

func trim(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}

// human writes a length of time the way people say it: "5 h 20 min", "3 days", "40 min".
func human(d time.Duration) string {
	if d < 0 {
		d = -d
	}
	switch {
	case d < time.Minute:
		return "under a minute"
	case d < time.Hour:
		return fmt.Sprintf("%d min", int(d.Minutes()))
	case d < 48*time.Hour:
		h := int(d.Hours())
		m := int(d.Minutes()) - h*60
		if m == 0 {
			return fmt.Sprintf("%d h", h)
		}
		return fmt.Sprintf("%d h %d min", h, m)
	default:
		return fmt.Sprintf("%d days", int(d.Hours()/24))
	}
}

func plural(n int, one, many string) string {
	if n == 1 {
		return fmt.Sprintf("1 %s", one)
	}
	return fmt.Sprintf("%d %s", n, many)
}

func uptr(v uint) *uint {
	if v == 0 {
		return nil
	}
	return &v
}
