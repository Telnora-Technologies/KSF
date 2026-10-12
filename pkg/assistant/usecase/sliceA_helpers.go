package usecase

// Slice A of the Admin Assistant: operations and people. Shared helpers. Every flow of this slice has an
// ID starting "adm-", is Admin only (Who left empty, and checked again inside Execute), never deletes
// anything, and reuses the same backend functions the normal screens use.

import (
	"errors"
	"fmt"
	"strings"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/assistant/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
)

// admOnly is the defence in depth: many backend functions rely on the route middleware alone.
func admOnly(actor userModel.Users) error {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return errors.New("only an Admin can do this")
	}
	return nil
}

// admRows lists a person's roster rows on one operation.
func admRows(db *gorm.DB, opID, userID uint) []srModel.SpecialRoleAssignment {
	var rows []srModel.SpecialRoleAssignment
	db.Where("operation_id = ? AND user_id = ?", opID, userID).Order("role ASC").Find(&rows)
	return rows
}

func admIDs(f fields) (opID, userID uint) {
	opID, _ = num(f["operation"])
	userID, _ = num(f["person"])
	return
}

// admManyTeams says the chosen person is on two or more teams of the chosen operation (so we must ask which).
func admManyTeams(f fields) bool {
	db := database.GetDB()
	if db == nil {
		return false
	}
	oid, uid := admIDs(f)
	if oid == 0 || uid == 0 {
		return false
	}
	return len(admRows(db, oid, uid)) >= 2
}

// admTeamOptions lists the teams the person is on for the operation.
func admTeamOptions(withAll bool) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		oid, uid := admIDs(f)
		rows := admRows(db, oid, uid)
		out := make([]model.Option, 0, len(rows)+1)
		for _, r := range rows {
			label := roleLabel(string(r.Role))
			if r.IsLead {
				label += " (team lead)"
			}
			out = append(out, model.Option{Value: string(r.Role), Label: label})
		}
		if withAll && len(rows) > 1 {
			out = append(out, model.Option{Value: "all", Label: "All of these teams"})
		}
		return out
	}
}

// admPickRows turns the answer to "which team" into the roster rows it means. The answer is optional when
// the person is on one team only.
func admPickRows(db *gorm.DB, f fields, allowAll bool) ([]srModel.SpecialRoleAssignment, error) {
	oid, uid := admIDs(f)
	rows := admRows(db, oid, uid)
	who, op := personName(db, f["person"]), opName(db, f["operation"])
	if len(rows) == 0 {
		return nil, fmt.Errorf("%s is not on the roster of %s", who, op)
	}
	role := f["role"]
	if role == "" || role == model.Skip {
		if len(rows) == 1 {
			return rows, nil
		}
		return nil, fmt.Errorf("%s is on %d teams of %s: say which team", who, len(rows), op)
	}
	if role == "all" {
		if !allowAll {
			return nil, errors.New("please pick one team")
		}
		return rows, nil
	}
	for _, r := range rows {
		if string(r.Role) == role {
			return []srModel.SpecialRoleAssignment{r}, nil
		}
	}
	return nil, fmt.Errorf("%s is not on the %s team of %s", who, roleLabel(role), op)
}

// admRegister adds the "Warning:" checks of a new flow to the shared warning mechanism.
func admRegister(id string, fn func(db *gorm.DB, f fields) []string) {
	warners[id] = fn
}

// admTitles gives the new answers readable names on the "I understood" chips.
func init() {
	for k, v := range map[string]string{
		"what": "What to change", "new_name": "New name", "new_venue": "New venue", "new_date": "New date",
		"new_start": "New start time", "new_end": "New end time", "new_end_date": "New last day",
		"lead_action": "Action", "account": "Account", "new_phone": "New phone", "new_email": "New email",
		"person_b": "Second person", "person_c": "Third person", "shift": "Shift", "reason": "Reason",
		"edit_action": "Action", "role_action": "Action",
	} {
		fieldTitles[k] = v
	}
}

func joinNames(names []string) string {
	switch len(names) {
	case 0:
		return ""
	case 1:
		return names[0]
	}
	return strings.Join(names[:len(names)-1], ", ") + " and " + names[len(names)-1]
}
