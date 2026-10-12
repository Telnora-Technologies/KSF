package usecase

// The KSF Assistant's actions and look-ups. Every action reuses the same server functions the normal
// screens use, so the same rules, notifications and audit lines apply. Nothing here deletes anything:
// "delete an operation" is answered by offering to archive it, which can be undone.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	attendanceUsecase "github.com/ksf-service/pkg/attendance/usecase"
	opMapUsecase "github.com/ksf-service/pkg/operation_map/usecase"
	opModel "github.com/ksf-service/pkg/operations/model"
	opUsecase "github.com/ksf-service/pkg/operations/usecase"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	rcUsecase "github.com/ksf-service/pkg/routine_check/usecase"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	srUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

var roleLabels = map[string]string{
	"surveillance": "Surveillance", "access_control": "Access Control", "traffic_unit": "Traffic Unit",
	"crowd_control": "Crowd Control", "quick_response": "QRF", "transport_lead": "Transport Lead",
	"transport_dispatcher": "Transport Dispatcher", "transport_coordinator": "Transport Coordinator",
	"transport_conductor": "Transport Conductor", "gideon": "Gideon",
}

func roleLabel(role string) string {
	if l, ok := roleLabels[role]; ok {
		return l
	}
	return strings.ReplaceAll(role, "_", " ")
}

func statusWords(status string) string {
	switch status {
	case opModel.OperationStatusScheduled:
		return "scheduled"
	case opModel.OperationStatusActive:
		return "running"
	case opModel.OperationStatusCompleted:
		return "ended"
	case opModel.OperationStatusArchived:
		return "archived"
	case opModel.OperationStatusCancelled:
		return "cancelled"
	}
	return status
}

// opOptions lists operations (newest first) with the given statuses (all when none are named).
func opOptions(db *gorm.DB, statuses ...string) []model.Option {
	var rows []struct {
		ID        uint
		Name      string
		Status    string
		EventDate string
	}
	q := db.Table("operations").Select("id, name, status, event_date").Order("id DESC").Limit(15)
	if len(statuses) > 0 {
		q = q.Where("status IN ?", statuses)
	}
	q.Scan(&rows)
	out := make([]model.Option, 0, len(rows))
	for _, r := range rows {
		out = append(out, model.Option{
			Value: strconv.FormatUint(uint64(r.ID), 10),
			Label: fmt.Sprintf("%s (%s, %s)", r.Name, statusWords(r.Status), r.EventDate),
		})
	}
	return out
}

func operationOptions(statuses ...string) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option { return opOptions(db, statuses...) }
}

func opName(db *gorm.DB, id string) string {
	n, ok := num(id)
	if !ok {
		return "that operation"
	}
	var name string
	db.Table("operations").Select("name").Where("id = ?", n).Scan(&name)
	if name == "" {
		return "that operation"
	}
	return name
}

func personName(db *gorm.DB, id string) string {
	if l, ok := personLabel(db, id); ok {
		return l
	}
	return "that person"
}

func prettyDate(d string) string {
	if t, err := time.Parse("2006-01-02", d); err == nil {
		return t.Format("2 Jan 2006")
	}
	return d
}

func checkName(max int, what string) func(*gorm.DB, string, fields) (string, error) {
	return func(db *gorm.DB, v string, f fields) (string, error) {
		v = strings.TrimSpace(v)
		if v == "" {
			return "", fmt.Errorf("Please type the %s.", what)
		}
		if len([]rune(v)) > max {
			return "", fmt.Errorf("That is too long: keep the %s under %d characters.", what, max)
		}
		return v, nil
	}
}

var usernameRe = regexp.MustCompile(`^[A-Za-z0-9._-]+$`)

func init() {
	flows = []flowDef{
		// ================================================================ actions
		{
			ID: "create-operation", Title: "Create an operation",
			Keywords: []string{"create operation", "create an operation", "new operation", "add operation", "add an operation", "start operation", "make an operation", "set up operation"},
			Fields: []fieldDef{
				{Key: "name", Kind: model.KindText, Prompt: "What is the operation called?",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						v, err := checkName(120, "name")(db, v, f)
						if err != nil {
							return "", err
						}
						var n int64
						db.Model(&opModel.Operations{}).Where("LOWER(name) = ?", strings.ToLower(v)).Count(&n)
						if n > 0 {
							return "", fmt.Errorf("An operation called “%s” already exists. Please choose another name.", v)
						}
						return v, nil
					}},
				{Key: "venue", Kind: model.KindText, Prompt: "Where will it take place (the venue)?", Check: checkName(120, "venue")},
				{Key: "date", Kind: model.KindDate, Prompt: "What date does it start? Type it (for example 12/10/2026) or tap a button.",
					Options: func(*gorm.DB, fields) []model.Option { return dateOptions() },
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						d, err := parseDate(v)
						if err != nil {
							return "", err
						}
						if err := opModel.ValidateEventDateNotPast(d); err != nil {
							return "", err
						}
						return d, nil
					}},
				{Key: "end_date", Kind: model.KindDate, Prompt: "Does it end on the same day? If it runs over several days, type the last date.", Optional: true, SkipLabel: "Same day",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						d, err := parseDate(v)
						if err != nil {
							return "", err
						}
						if d < f["date"] {
							return "", errors.New("The last day cannot be before the first day.")
						}
						return d, nil
					}},
				{Key: "start_time", Kind: model.KindTime, Prompt: "What time does it start? (Nigerian time, for example 8:00 am)", Check: func(db *gorm.DB, v string, f fields) (string, error) { return parseTime(v) }},
				{Key: "end_time", Kind: model.KindTime, Prompt: "What time does it end?",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						t, err := parseTime(v)
						if err != nil {
							return "", err
						}
						sameDay := f["end_date"] == "" || f["end_date"] == model.Skip || f["end_date"] == f["date"]
						if sameDay && f["start_time"] != "" && t < f["start_time"] {
							return "", errors.New("The end time is before the start time. If it ends on a later day, start again and give the last date.")
						}
						return t, nil
					}},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				startLine := "Its start time has already come, so it starts running as soon as it is created."
				if opUsecase.WillBeScheduled(f["date"], f["start_time"]) {
					startLine = "It will be scheduled and start by itself at its start time. Until then you can prepare it (roster, Gideon)."
				}
				when := prettyDate(f["date"])
				if f["end_date"] != "" && f["end_date"] != model.Skip && f["end_date"] != f["date"] {
					when += " to " + prettyDate(f["end_date"])
				}
				return []string{
					"Operation: " + f["name"],
					"Venue: " + f["venue"],
					"Date: " + when,
					"Time: " + f["start_time"] + " to " + f["end_time"] + " (Nigerian time)",
					startLine,
				}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				op := opModel.Operations{Name: f["name"], Venue: f["venue"], EventDate: f["date"], StartTime: f["start_time"], EndTime: f["end_time"], CreatorId: actor.ID}
				if e := f["end_date"]; e != "" && e != model.Skip && e != f["date"] {
					op.EndDate = &e
				}
				if err := op.Validate(); err != nil {
					return result{}, err
				}
				op.Creator = &actor
				created, err := opUsecase.CreateOperations(op)
				if err != nil {
					return result{}, err
				}
				id := strconv.FormatUint(uint64(created.ID), 10)
				doneText := "Done. “" + created.Name + "” has been created and is running."
				if created.Status == opModel.OperationStatusScheduled {
					doneText = "Done. “" + created.Name + "” has been created and is scheduled. It will start by itself on " + opUsecase.StartText(created) + " (Nigerian time)."
				}
				return result{
					Messages: []string{doneText},
					Follow: []model.Option{
						{Value: "assign-gideon", Label: "Assign a Gideon to it", Flow: "assign-gideon", Fields: map[string]string{"operation": id}},
						{Value: "add-roster", Label: "Put people on its roster", Flow: "add-roster", Fields: map[string]string{"operation": id}},
					},
				}, nil
			},
		},
		{
			ID: "assign-gideon", Title: "Assign a Gideon to an operation",
			Keywords: []string{"assign gideon", "assign a gideon", "make gideon", "appoint gideon", "new gideon", "set gideon", "change gideon", "gideon"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled)},
				{Key: "person", Kind: model.KindPerson, Prompt: "Who will command it? Type a name to search."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{personName(db, f["person"]) + " will be the Gideon (commander) of " + opName(db, f["operation"]) + ".",
					"They are told straight away. A Gideon commands one running operation at a time."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				uid, _ := num(f["person"])
				oid, _ := num(f["operation"])
				op, err := opUsecase.AttachOperationToUser(uid, oid, actor)
				if err != nil {
					return result{}, err
				}
				return result{
					Messages: []string{"Done. " + personName(db, f["person"]) + " is now the Gideon of “" + op.Name + "”."},
					Follow:   []model.Option{{Value: "add-roster", Label: "Put people on its roster", Flow: "add-roster", Fields: map[string]string{"operation": f["operation"]}}},
				}, nil
			},
		},
		{
			ID: "add-roster", Title: "Put a person on an operation's roster",
			Keywords: []string{"add to roster", "add to the roster", "roster", "put on operation", "put on an operation", "add people", "add a person", "add person", "assign person", "team lead", "make team lead", "make a team lead"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled)},
				{Key: "role", Kind: model.KindChoice, Prompt: "Which team (role) are they joining?",
					Options: func(*gorm.DB, fields) []model.Option {
						out := make([]model.Option, 0, len(userModel.RosterGrantedRoles))
						for _, r := range userModel.RosterGrantedRoles {
							out = append(out, model.Option{Value: string(r), Label: roleLabel(string(r))})
						}
						return out
					}},
				{Key: "person", Kind: model.KindPerson, Prompt: "Who is joining? Type a name to search."},
				{Key: "lead", Kind: model.KindYesNo, Prompt: "Make them the team lead of this team on this operation?"},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{"Add " + personName(db, f["person"]) + " to " + opName(db, f["operation"]) + " in " + roleLabel(f["role"]) + "."}
				if f["lead"] == "yes" {
					lines = append(lines, "They will also be made the team lead of "+roleLabel(f["role"])+" (any current lead of that team stops being lead).")
				}
				return append(lines, "They are told they were added.")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				uid, _ := num(f["person"])
				oid, _ := num(f["operation"])
				req := srModel.CreateSpecialRoleAssignmentRequest{Role: srModel.SpecialRole(f["role"]), UserID: uid, OperationID: oid}
				if err := req.Validate(); err != nil {
					return result{}, err
				}
				a, err := srUsecase.CreateSpecialRoleAssignment(req, actor)
				if err != nil {
					return result{}, err
				}
				msgs := []string{"Done. " + personName(db, f["person"]) + " is on " + opName(db, f["operation"]) + " in " + roleLabel(f["role"]) + "."}
				if f["lead"] == "yes" {
					if _, err := srUsecase.SetRosterLead(a.ID, actor); err != nil {
						msgs = append(msgs, "They were added, but I could not make them team lead: "+err.Error())
					} else {
						msgs = append(msgs, "They are now the team lead.")
					}
				}
				return result{Messages: msgs, Follow: []model.Option{{
					Value: "add-roster", Label: "Add another person to the same team", Flow: "add-roster",
					Fields: map[string]string{"operation": f["operation"], "role": f["role"]},
				}}}, nil
			},
		},
		{
			ID: "add-user", Title: "Add a user",
			Keywords: []string{"add user", "add a user", "new user", "create user", "create a user", "create account", "new account", "add account", "register user"},
			Fields: []fieldDef{
				{Key: "firstname", Kind: model.KindText, Prompt: "First name?", Check: checkName(50, "first name")},
				{Key: "lastname", Kind: model.KindText, Prompt: "Last name?", Check: checkName(50, "last name")},
				{Key: "username", Kind: model.KindText, Prompt: "Username? (3 to 50 letters or numbers, no spaces, for example d.pogu)",
					Check: func(db *gorm.DB, v string, f fields) (string, error) {
						v = strings.TrimSpace(v)
						if len(v) < 3 || len(v) > 50 {
							return "", errors.New("The username must be 3 to 50 characters.")
						}
						if !usernameRe.MatchString(v) {
							return "", errors.New("Use only letters, numbers, dots, dashes and underscores, with no spaces.")
						}
						var n int64
						db.Model(&userModel.Users{}).Where("LOWER(user_name) = ?", strings.ToLower(v)).Count(&n)
						if n > 0 {
							return "", fmt.Errorf("The username “%s” is already taken.", v)
						}
						return v, nil
					}},
				{Key: "phone", Kind: model.KindText, Prompt: "Phone number? (optional)", Optional: true, SkipLabel: "No phone number",
					Check: checkName(30, "phone number")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				phone := f["phone"]
				if phone == "" || phone == model.Skip {
					phone = "none"
				}
				return []string{
					"Name: " + f["firstname"] + " " + f["lastname"],
					"Username: " + f["username"],
					"Phone: " + phone,
					"I will make a temporary password and show it to you once. They must choose their own the first time they sign in.",
					"The account has no role until you put the person on an operation's roster.",
				}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				temp, err := userUsecase.GenerateTempPassword()
				if err != nil {
					return result{}, errors.New("could not make a temporary password")
				}
				user := userModel.Users{Firstname: f["firstname"], Lastname: f["lastname"], UserName: f["username"], Password: temp, MustChangePassword: true}
				if p := f["phone"]; p != "" && p != model.Skip {
					user.Contact = p
				}
				created, err := userUsecase.RegisterUser(user, nil)
				if err != nil {
					return result{}, err
				}
				userrepo.UpdateAuditLogAbout(actor, created.ID, "create_user",
					fmt.Sprintf("%s created the account of %s (through the Assistant)", actor.AuditName(), created.AuditName()))
				return result{
					Messages: []string{"Done. The account for " + created.Firstname + " " + created.Lastname + " (" + created.UserName + ") was created.",
						"Give them the temporary password below now. It is shown only once."},
					Secret: temp,
					Follow: []model.Option{{Value: "add-roster", Label: "Put them on an operation's roster", Flow: "add-roster",
						Fields: map[string]string{"person": strconv.FormatUint(uint64(created.ID), 10)}}},
				}, nil
			},
		},
		{
			ID: "reset-password", Title: "Reset someone's password",
			Keywords: []string{"reset password", "reset a password", "reset someones password", "forgot password", "forgotten password", "new password", "password reset", "locked out", "cant sign in"},
			Fields: []fieldDef{
				{Key: "person", Kind: model.KindPerson, Prompt: "Whose password? Type a name to search."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Reset the password of " + personName(db, f["person"]) + ".",
					"I will make a temporary password and show it to you once. Their current sessions end, and they must choose their own password at next sign-in."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				uid, _ := num(f["person"])
				temp, err := userUsecase.AdminResetPassword(uid, actor)
				if err != nil {
					return result{}, err
				}
				return result{
					Messages: []string{"Done. The password of " + personName(db, f["person"]) + " was reset.", "Give them the temporary password below now. It is shown only once."},
					Secret:   temp,
				}, nil
			},
		},
		{
			ID: "change-operation", Title: "Start, end, cancel, archive or reactivate an operation",
			Keywords: []string{"start operation now", "start the operation", "start operation", "end operation", "end an operation", "end the operation", "archive", "archive operation", "cancel operation", "cancel an operation", "reactivate", "reactivate operation", "close operation", "stop operation", "delete operation", "delete an operation", "delete the operation", "delete this operation", "remove operation", "remove the operation"},
			Fields: []fieldDef{
				{Key: "action", Kind: model.KindChoice, Prompt: "What should happen to the operation?",
					Options: func(*gorm.DB, fields) []model.Option {
						return []model.Option{
							{Value: "start", Label: "Start a scheduled operation now"},
							{Value: "end", Label: "End it now"},
							{Value: "cancel", Label: "Cancel it"},
							{Value: "archive", Label: "Archive it (hide it, keep its records)"},
							{Value: "reactivate", Label: "Reactivate it"},
						}
					}},
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?",
					Options: func(db *gorm.DB, f fields) []model.Option {
						switch f["action"] {
						case "start":
							return opOptions(db, opModel.OperationStatusScheduled)
						case "end":
							return opOptions(db, opModel.OperationStatusActive)
						case "cancel":
							return opOptions(db, opModel.OperationStatusActive, opModel.OperationStatusScheduled)
						case "archive":
							return opOptions(db, opModel.OperationStatusScheduled, opModel.OperationStatusActive, opModel.OperationStatusCompleted, opModel.OperationStatusCancelled)
						case "reactivate":
							return opOptions(db, opModel.OperationStatusArchived, opModel.OperationStatusCancelled)
						}
						return nil
					}},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				name := "“" + opName(db, f["operation"]) + "”"
				switch f["action"] {
				case "start":
					return []string{"Start " + name + " now, before its start time.", "It becomes a running operation straight away and its roster and Gideon are told."}
				case "end":
					return []string{"End " + name + " now.", "It stops being a running operation straight away: its map and check-ins close and its Gideon role ends."}
				case "cancel":
					return []string{"Cancel " + name + ".", "It stops running. You can reactivate it later."}
				case "archive":
					return []string{"Archive " + name + ".", "It is hidden from everyday use and keeps all its records. You can reactivate it later."}
				}
				return []string{"Reactivate " + name + ".", "It becomes a running operation again."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				oid, _ := num(f["operation"])
				var op opModel.Operations
				var err error
				var did string
				switch f["action"] {
				case "start":
					op, err = opUsecase.StartOperationNow(oid, actor)
					did = "running now"
				case "end":
					op, err = opUsecase.EndOperationNow(oid, actor)
					did = "ended"
				case "cancel":
					op, err = opUsecase.CancelOperation(oid, actor)
					did = "cancelled"
				case "archive":
					op, err = opUsecase.ArchiveOperation(oid, actor)
					did = "archived"
				case "reactivate":
					op, err = opUsecase.ReactivateOperation(oid, actor)
					did = "running again"
				default:
					return result{}, errors.New("I do not know that action")
				}
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. “" + op.Name + "” is now " + did + "."}}, nil
			},
		},
		{
			ID: "ask-routine-check", Title: "Ask everyone on an operation for a routine check",
			Keywords: []string{"ask for a routine check", "ask for routine check", "ask everyone", "routine check", "ask for an update", "ask for updates", "status update", "request routine check"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive)},
				{Key: "note", Kind: model.KindText, Prompt: "Add a short note for them? (optional, up to 300 characters)", Optional: true, SkipLabel: "No note",
					Check: checkName(rcModel.MaxRequestMessageLength, "note")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				lines := []string{"Ask everyone on " + opName(db, f["operation"]) + " (and its Gideon) to send a routine check now."}
				if n := f["note"]; n != "" && n != model.Skip {
					lines = append(lines, "Your note: "+n)
				}
				return append(lines, "They get a notification and a red banner until they send one. It stays open for 48 hours.")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				oid, _ := num(f["operation"])
				note := f["note"]
				if note == model.Skip {
					note = ""
				}
				view, err := rcUsecase.CreateRequest(actor, rcModel.CreateRequestRequest{OperationId: oid, Scope: rcModel.ScopeEveryone, Message: note})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. I asked %s on %s for a routine check.", peopleCount(len(view.Targets)), opName(db, f["operation"]))}}, nil
			},
		},

		// ============================================================== look-ups
		{
			ID: "who-checked-in", Title: "Who has checked in today?",
			Keywords: []string{"who checked in", "who has checked in", "checked in", "check ins", "check in list", "attendance", "who is here", "who has arrived", "who arrived"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive)},
				roleFilterField(),
			},
			Lookup: lookupCheckedIn,
		},
		{
			ID: "where-is", Title: "Where is a person?",
			Keywords: []string{"where is", "where is he", "find a person", "find person", "locate", "position of", "where are they"},
			Fields: []fieldDef{
				{Key: "name", Kind: model.KindText, Prompt: "Whose position? Type a name.", Check: checkName(60, "name")},
			},
			Lookup: lookupWhereIs,
		},
		{
			ID: "briefing", Title: "What needs my attention?",
			Keywords: []string{"briefing", "morning briefing", "what needs attention", "what needs my attention", "anything i should know", "what is happening", "whats happening", "overview", "what should i do", "good morning", "summary of today", "daily summary", "any problems"},
			Lookup:   lookupBriefing,
		},
		{
			ID: "routine-issues", Title: "Any routine check issues today?",
			Keywords: []string{"routine check issues", "routine issues", "any issues", "issues today", "problems today", "reported issues", "any problems", "issues reported"},
			Lookup:   lookupIssues,
		},
		{
			ID: "roster-count", Title: "How many people are on an operation?",
			Keywords: []string{"how many people", "how many are on", "roster count", "team sizes", "who is on the roster", "who is on", "roster size", "how many on"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive)},
			},
			Lookup: lookupRoster,
		},
	}
	flows = append(flows, moreLookupFlows()...)
	flows = append(flows, moreActionFlows()...)
}

// ---------------------------------------------------------------- look-ups

func lookupCheckedIn(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	oid, _ := num(f["operation"])
	rows, err := attendanceUsecase.List(actor, oid, "")
	if err != nil {
		return result{}, err
	}
	seen := map[uint]attendanceModel.View{}
	for _, r := range rows {
		if r.OperationId == oid {
			seen[r.UserId] = r
		}
	}
	var roster []struct {
		ID        uint
		Firstname string
		Lastname  string
	}
	role := roleFilter(f)
	db.Raw(`SELECT DISTINCT u.id AS id, u.firstname AS firstname, u.lastname AS lastname
		FROM special_role_assignments s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
		WHERE s.operation_id = ? AND (? = '' OR s.role = ?) ORDER BY u.firstname`, oid, role, role).Scan(&roster)
	name := opName(db, f["operation"]) + teamSuffix(role)
	var inLines, notYet []string
	for _, p := range roster {
		full := strings.TrimSpace(p.Firstname + " " + p.Lastname)
		if v, ok := seen[p.ID]; ok {
			line := "• " + full + ", " + whenText(v.CheckedInAt)
			if v.InOutsideVenue {
				line += " (outside the venue)"
			}
			if v.CheckedOutAt != nil {
				line += ", checked out " + whenText(*v.CheckedOutAt)
			}
			inLines = append(inLines, line)
		} else {
			notYet = append(notYet, full)
		}
	}
	msgs := []string{fmt.Sprintf("On %s today: %d of %s on the roster have checked in.", name, len(inLines), peopleCount(len(roster)))}
	if len(inLines) > 0 {
		msgs = append(msgs, "Checked in:")
		msgs = append(msgs, capLines(inLines, 25)...)
	}
	if len(notYet) > 0 {
		msgs = append(msgs, "Not yet: "+strings.Join(capLines(notYet, 25), ", ")+".")
	}
	return result{Messages: msgs}, nil
}

func capLines(lines []string, max int) []string {
	if len(lines) <= max {
		return lines
	}
	return append(lines[:max:max], fmt.Sprintf("…and %d more.", len(lines)-max))
}

func lookupWhereIs(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	people, err := opMapUsecase.FindPerson(actor, f["name"])
	if err != nil {
		return result{}, err
	}
	if len(people) == 0 {
		return result{Messages: []string{"I could not find anyone called “" + f["name"] + "”."}}, nil
	}
	var msgs []string
	for _, p := range people {
		line := p.Name
		if p.OperationName != "" {
			line += " (" + roleLabel(p.Role) + " on " + p.OperationName + ")"
		}
		switch {
		case !p.HasPosition:
			line += ": no position yet."
		default:
			ago := "just now"
			if p.MinutesAgo != nil && *p.MinutesAgo > 0 {
				ago = fmt.Sprintf("%d min ago", *p.MinutesAgo)
			}
			line += ": last seen " + ago
			if p.Address != "" {
				line += " near " + p.Address
			}
			if p.Stale {
				line += ". That position is old, so they may have moved."
			} else {
				line += "."
			}
		}
		msgs = append(msgs, line)
	}
	return result{Messages: msgs}, nil
}

func lookupIssues(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	checks, err := rcUsecase.List(actor, 0, "", rcModel.StatusIssue)
	if err != nil {
		return result{}, err
	}
	if len(checks) == 0 {
		return result{Messages: []string{"No routine check issues have been reported today."}}, nil
	}
	lines := make([]string, 0, len(checks))
	for _, c := range checks {
		who := strings.TrimSpace(c.Firstname + " " + c.Lastname)
		note := c.Notes
		if r := []rune(note); len(r) > 140 {
			note = string(r[:140]) + "…"
		}
		where := ""
		if c.OperationName != "" {
			where = " on " + c.OperationName
		}
		lines = append(lines, fmt.Sprintf("• %s%s, %s: %s", who, where, c.CreatedAt.In(timeutil.WAT).Format("3:04 pm"), note))
	}
	msgs := []string{fmt.Sprintf("%d routine check issue(s) reported today:", len(checks))}
	return result{Messages: append(msgs, capLines(lines, 15)...)}, nil
}

func lookupRoster(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	oid, _ := num(f["operation"])
	var counts []struct {
		Role string
		N    int
	}
	db.Raw(`SELECT role AS role, COUNT(DISTINCT user_id) AS n FROM special_role_assignments WHERE operation_id = ? GROUP BY role ORDER BY role`, oid).Scan(&counts)
	var leads []struct {
		Role      string
		Firstname string
		Lastname  string
	}
	db.Raw(`SELECT s.role AS role, u.firstname AS firstname, u.lastname AS lastname
		FROM special_role_assignments s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
		WHERE s.operation_id = ? AND s.is_lead = ?`, oid, true).Scan(&leads)
	leadOf := map[string]string{}
	for _, l := range leads {
		leadOf[l.Role] = strings.TrimSpace(l.Firstname + " " + l.Lastname)
	}
	var g struct{ Firstname, Lastname string }
	db.Raw(`SELECT u.firstname AS firstname, u.lastname AS lastname FROM operations o JOIN users u ON u.id = o.gideon_id WHERE o.id = ?`, oid).Scan(&g)
	gideon := strings.TrimSpace(g.Firstname + " " + g.Lastname)
	name := opName(db, f["operation"])
	if len(counts) == 0 {
		msg := name + " has nobody on its roster yet."
		if gideon != "" {
			msg += " Its Gideon is " + gideon + "."
		}
		return result{Messages: []string{msg}}, nil
	}
	total := 0
	msgs := []string{}
	for _, c := range counts {
		total += c.N
		line := fmt.Sprintf("• %s: %d", roleLabel(c.Role), c.N)
		if l := leadOf[c.Role]; l != "" {
			line += " (team lead: " + l + ")"
		}
		msgs = append(msgs, line)
	}
	head := fmt.Sprintf("%s has %s on its roster:", name, peopleCount(total))
	if gideon != "" {
		msgs = append(msgs, "Gideon: "+gideon)
	}
	return result{Messages: append([]string{head}, msgs...)}, nil
}

// peopleCount writes a number of people the way a person would: 1 person, 3 people.
func peopleCount(n int) string {
	if n == 1 {
		return "1 person"
	}
	return fmt.Sprintf("%d people", n)
}
