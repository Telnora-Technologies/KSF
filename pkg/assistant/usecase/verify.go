package usecase

// After an action runs, the Assistant looks at the saved record again and says what is really there,
// instead of repeating what the function said it did. A mismatch is shown plainly and written to the audit log.

import (
	"strings"

	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"gorm.io/gorm"
)

// readBack runs the flow's Verify (if it has one) and words the outcome.
func readBack(db *gorm.DB, actor userModel.Users, fl *flowDef, f fields) []string {
	if fl.Verify == nil {
		return nil
	}
	lines := fl.Verify(db, actor, f)
	if len(lines) == 0 {
		return nil
	}
	var out []string
	problem := false
	for _, l := range lines {
		if strings.HasPrefix(l, "Problem:") {
			problem = true
			out = append(out, "I checked and something is not as expected: "+strings.TrimSpace(strings.TrimPrefix(l, "Problem:")))
		} else {
			out = append(out, "Checked: "+l)
		}
	}
	if problem {
		userrepo.UpdateAuditLog(actor, "assistant_failed", "the KSF Assistant read back "+fl.Title+" and the record did not match: "+strings.Join(lines, "; "))
	}
	return out
}

// sensitiveLookups are the look-ups that show where or who a person is: using them is written down.
var sensitiveLookups = []string{"where-is", "person-info", "recent-activity", "vip-on-site", "what-people-asked", "refused-checkins"}

// readOperation re-reads one operation straight from the database.
func readOperation(db *gorm.DB, id string) (opModel.Operations, bool) {
	oid, ok := num(id)
	if !ok {
		return opModel.Operations{}, false
	}
	var op opModel.Operations
	if err := db.First(&op, oid).Error; err != nil {
		return opModel.Operations{}, false
	}
	return op, true
}

func init() {
	for _, id := range sensitiveLookups {
		if fl := findFlow(id); fl != nil {
			fl.Sensitive = true
		}
	}
	setVerify := func(id string, v func(db *gorm.DB, actor userModel.Users, f fields) []string) {
		if fl := findFlow(id); fl != nil {
			fl.Verify = v
		}
	}

	setVerify("create-operation", func(db *gorm.DB, actor userModel.Users, f fields) []string {
		var op opModel.Operations
		if err := db.Where("LOWER(name) = ?", strings.ToLower(f["name"])).First(&op).Error; err != nil {
			return []string{"Problem: I cannot find “" + f["name"] + "” in the records."}
		}
		if op.EventDate != f["date"] || op.StartTime != f["start_time"] || op.EndTime != f["end_time"] || op.Venue != f["venue"] {
			return []string{"Problem: the saved operation has different details from what you asked (" + op.Venue + ", " + op.EventDate + ", " + op.StartTime + " to " + op.EndTime + ")."}
		}
		return []string{"“" + op.Name + "” is saved as " + statusWords(op.Status) + ", " + prettyDate(op.EventDate) + ", " + op.StartTime + " to " + op.EndTime + "."}
	})
	setVerify("assign-gideon", func(db *gorm.DB, actor userModel.Users, f fields) []string {
		op, ok := readOperation(db, f["operation"])
		uid, _ := num(f["person"])
		if !ok {
			return []string{"Problem: I cannot find that operation any more."}
		}
		if op.GideonId != uid {
			return []string{"Problem: the operation does not show " + personName(db, f["person"]) + " as its Gideon."}
		}
		return []string{personName(db, f["person"]) + " is recorded as the Gideon of “" + op.Name + "”."}
	})
	setVerify("add-roster", func(db *gorm.DB, actor userModel.Users, f fields) []string {
		uid, _ := num(f["person"])
		oid, _ := num(f["operation"])
		var a srModel.SpecialRoleAssignment
		if err := db.Where("user_id = ? AND operation_id = ? AND role = ?", uid, oid, f["role"]).First(&a).Error; err != nil {
			return []string{"Problem: I cannot find " + personName(db, f["person"]) + " on that roster."}
		}
		if f["lead"] == "yes" && !a.IsLead {
			return []string{"Problem: they are on the roster but not marked as team lead."}
		}
		line := personName(db, f["person"]) + " is on the roster of " + opName(db, f["operation"]) + " as " + roleLabel(f["role"])
		if a.IsLead {
			line += " (team lead)"
		}
		return []string{line + "."}
	})
	setVerify("change-operation", func(db *gorm.DB, actor userModel.Users, f fields) []string {
		op, ok := readOperation(db, f["operation"])
		if !ok {
			return []string{"Problem: I cannot find that operation any more."}
		}
		want := map[string][]string{
			"start":      {opModel.OperationStatusActive},
			"end":        {opModel.OperationStatusCompleted},
			"cancel":     {opModel.OperationStatusCancelled},
			"archive":    {opModel.OperationStatusArchived},
			"reactivate": {opModel.OperationStatusActive, opModel.OperationStatusScheduled},
		}[f["action"]]
		for _, w := range want {
			if op.Status == w {
				return []string{"“" + op.Name + "” now shows as " + statusWords(op.Status) + "."}
			}
		}
		return []string{"Problem: “" + op.Name + "” shows as " + statusWords(op.Status) + ", not what was asked."}
	})
	setVerify("add-user", func(db *gorm.DB, actor userModel.Users, f fields) []string {
		var u userModel.Users
		if err := db.Where("LOWER(user_name) = ?", strings.ToLower(f["username"])).First(&u).Error; err != nil {
			return []string{"Problem: I cannot find the new account."}
		}
		if !u.MustChangePassword {
			return []string{"Problem: the account is not set to make them choose their own password."}
		}
		return []string{u.Firstname + " " + u.Lastname + " (" + u.UserName + ") exists, is " + string(u.Status) + " and must choose a new password at first sign-in."}
	})
}
