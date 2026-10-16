package usecase

// The protected Finance seat, part 5: the background checks.
//
//   - A person who holds BOTH Admin and Finance (an account made before the rule existed, such as a test account) is
//     not broken, but is flagged: a private warning on the Finance warnings list, and a once-a-day email to the owner.
//   - Proposals older than 7 days end.
//   - Break-glass lines written by the owner's SQL script are announced.

import (
	"fmt"
	"strings"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// seatBothKey is the key of the private "holds both Admin and Finance" warning. It is deliberately not in
// checkDefs, so it has no on/off switch on the settings list.
const seatBothKey = "seat_both_roles"

var seatBothDef = checkDef{Key: seatBothKey, Label: "Admin and Finance in one person", DefaultEnabled: true,
	Description: "One person holds both the Admin role and the protected Finance seat.", Run: checkSeatBoth}

// BothRolesSentence is the exact warning line.
func BothRolesSentence(name string) string {
	return name + " holds both Admin and Finance. Separate them before real use."
}

type bothRow struct {
	ID                            uint
	Firstname, Lastname, UserName string
}

func peopleHoldingBoth(db *gorm.DB) []bothRow {
	var rows []bothRow
	db.Raw(`SELECT DISTINCT u.id AS id, u.firstname AS firstname, u.lastname AS lastname, u.user_name AS user_name
		FROM users u
		JOIN user_roles a ON a.user_id = u.id JOIN roles ra ON ra.id = a.role_id AND ra.name = ?
		JOIN user_roles f ON f.user_id = u.id JOIN roles rf ON rf.id = f.role_id AND rf.name = ?
		WHERE u.deleted_at IS NULL AND (u.status = 'active' OR u.status = '' OR u.status IS NULL)
		ORDER BY u.id`, string(userModel.ROLE_ADMIN), string(userModel.ROLE_FINANCE)).Scan(&rows)
	return rows
}

func (b bothRow) name() string {
	return holderRow{ID: b.ID, Firstname: b.Firstname, Lastname: b.Lastname, UserName: b.UserName}.name()
}

func checkSeatBoth(c *checkCtx) []hit {
	var out []hit
	for _, b := range peopleHoldingBoth(c.db) {
		s := BothRolesSentence(b.name())
		out = append(out, hit{Subject: fmt.Sprintf("user%d", b.ID), Severity: model.SevSerious, Title: s,
			Why: s + " The Admin can change accounts and reset passwords, so the Finance seat should be held by someone who is not an Admin. " +
				"This account keeps working for now; ask the Admin to give one of the two roles to someone else.",
			Data: map[string]interface{}{"user_id": b.ID}})
	}
	return out
}

// RunSeatChecks is called by the background round.
func RunSeatChecks() {
	db := dbh()
	ExpireSeatProposals()
	ScanBreakGlass()
	runOneCheck(db, &seatBothDef, now())
	mailBothRolesDaily(db)
}

// mailBothRolesDaily emails the owner about accounts that hold both roles, at most once a day.
func mailBothRolesDaily(db *gorm.DB) int {
	rows := peopleHoldingBoth(db)
	if len(rows) == 0 {
		return 0
	}
	res := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&model.JobRun{Job: "bothmail", Day: today(), At: now()})
	if res.Error != nil || res.RowsAffected == 0 {
		return 0
	}
	var names []string
	for _, b := range rows {
		names = append(names, BothRolesSentence(b.name()))
	}
	emailAlert("one person holds both Admin and Finance", strings.Join(names, "\n"))
	return len(rows)
}
