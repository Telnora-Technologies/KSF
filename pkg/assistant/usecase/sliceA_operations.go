package usecase

// Slice A, operations: change an operation's details, take a person off a roster, make or stop a team
// lead, and list who is on a roster.

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	opUsecase "github.com/ksf-service/pkg/operations/usecase"
	srUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- edit an operation

// admEditKey maps "what to change" to the answer that holds the new value.
var admEditKey = map[string]string{
	"name": "new_name", "venue": "new_venue", "date": "new_date",
	"start_time": "new_start", "end_time": "new_end", "end_date": "new_end_date",
}

var admEditWords = map[string]string{
	"name": "name", "venue": "venue", "date": "date", "start_time": "start time",
	"end_time": "end time", "end_date": "last day",
}

// admEditableStatus: only an operation that has not ended can be edited here.
func admEditableStatus(status string) bool {
	return status == opModel.OperationStatusScheduled || status == opModel.OperationStatusActive
}

func admWhatOptions(db *gorm.DB, f fields) []model.Option {
	all := []model.Option{
		{Value: "name", Label: "Its name"},
		{Value: "venue", Label: "Its venue"},
		{Value: "date", Label: "Its date"},
		{Value: "start_time", Label: "Its start time"},
		{Value: "end_time", Label: "Its end time"},
		{Value: "end_date", Label: "Its last day (several-day operation)"},
	}
	// Moving the start of an operation that is already running makes no sense: only a scheduled one can.
	if op, ok := readOperation(db, f["operation"]); ok && op.Status == opModel.OperationStatusActive {
		return []model.Option{all[0], all[1], all[4], all[5]}
	}
	return all
}

// admCurrentValue is the saved value of one detail, written for a person.
func admCurrentValue(op opModel.Operations, what string) string {
	switch what {
	case "name":
		return op.Name
	case "venue":
		return op.Venue
	case "date":
		return prettyDate(op.EventDate)
	case "start_time":
		if op.StartTime == "" {
			return "not set"
		}
		return op.StartTime
	case "end_time":
		if op.EndTime == "" {
			return "not set"
		}
		return op.EndTime
	case "end_date":
		if op.EndDate == nil || *op.EndDate == "" {
			return "none (a one-day operation)"
		}
		return prettyDate(*op.EndDate)
	}
	return ""
}

// admApplyEdit puts the new value into op and runs the same validation the Edit screen runs.
func admApplyEdit(op *opModel.Operations, f fields) error {
	switch f["what"] {
	case "name":
		op.Name = f["new_name"]
	case "venue":
		op.Venue = f["new_venue"]
	case "date":
		op.EventDate = f["new_date"]
	case "start_time":
		op.StartTime = f["new_start"]
	case "end_time":
		op.EndTime = f["new_end"]
	case "end_date":
		if v := f["new_end_date"]; v == "" || v == model.Skip {
			op.EndDate = nil
		} else {
			op.EndDate = &v
		}
	default:
		return errors.New("please say what you want to change")
	}
	if op.EndDate != nil && *op.EndDate != "" && *op.EndDate < op.EventDate {
		return errors.New("The last day cannot be before the first day.")
	}
	return op.Validate()
}

// admCheckEdit validates one candidate value against the saved operation.
func admCheckEdit(db *gorm.DB, f fields, key, value string) error {
	op, ok := readOperation(db, f["operation"])
	if !ok {
		return errors.New("I cannot find that operation any more.")
	}
	if !admEditableStatus(op.Status) {
		return fmt.Errorf("“%s” is %s, so it can no longer be edited.", op.Name, statusWords(op.Status))
	}
	g := fields{}
	for k, v := range f {
		g[k] = v
	}
	g[key] = value
	before := admCurrentValue(op, f["what"])
	cp := op
	if err := admApplyEdit(&cp, g); err != nil {
		return err
	}
	if admCurrentValue(cp, f["what"]) == before {
		return fmt.Errorf("That is what the %s already is.", admEditWords[f["what"]])
	}
	return nil
}

func admWhatIs(what string) func(f fields) bool {
	return func(f fields) bool { return f["what"] == what }
}

func admCheckNewName(db *gorm.DB, v string, f fields) (string, error) {
	v, err := checkName(120, "name")(db, v, f)
	if err != nil {
		return "", err
	}
	var n int64
	id, _ := num(f["operation"])
	db.Model(&opModel.Operations{}).Where("LOWER(name) = ? AND id <> ?", strings.ToLower(v), id).Count(&n)
	if n > 0 {
		return "", fmt.Errorf("An operation called “%s” already exists. Please choose another name.", v)
	}
	if err := admCheckEdit(db, f, "new_name", v); err != nil {
		return "", err
	}
	return v, nil
}

func admCheckNewVenue(db *gorm.DB, v string, f fields) (string, error) {
	v, err := checkName(120, "venue")(db, v, f)
	if err != nil {
		return "", err
	}
	if err := admCheckEdit(db, f, "new_venue", v); err != nil {
		return "", err
	}
	return v, nil
}

func admCheckNewDate(db *gorm.DB, v string, f fields) (string, error) {
	d, err := parseDate(v)
	if err != nil {
		return "", err
	}
	if err := opModel.ValidateEventDateNotPast(d); err != nil {
		return "", err
	}
	if err := admCheckEdit(db, f, "new_date", d); err != nil {
		return "", err
	}
	return d, nil
}

func admCheckNewTime(key string) func(*gorm.DB, string, fields) (string, error) {
	return func(db *gorm.DB, v string, f fields) (string, error) {
		t, err := parseTime(v)
		if err != nil {
			return "", err
		}
		if err := admCheckEdit(db, f, key, t); err != nil {
			return "", err
		}
		return t, nil
	}
}

func admCheckNewEndDate(db *gorm.DB, v string, f fields) (string, error) {
	d, err := parseDate(v)
	if err != nil {
		return "", err
	}
	if err := admCheckEdit(db, f, "new_end_date", d); err != nil {
		return "", err
	}
	return d, nil
}

var admToRe = regexp.MustCompile(`(?i)\b(?:to|as)\s+(.+)$`)

// admEditPre reads "change the date of X to friday" for the new value, when the detail is already known.
func admEditPre(db *gorm.DB, text string, f fields) []string {
	what := f["what"]
	key, ok := admEditKey[what]
	if !ok || f[key] != "" || f["operation"] == "" {
		return nil
	}
	m := admToRe.FindStringSubmatch(strings.TrimSpace(text))
	if m == nil {
		return nil
	}
	raw := strings.Trim(strings.TrimSpace(m[1]), ".!?\"“”")
	var v string
	var err error
	switch what {
	case "name":
		v, err = admCheckNewName(db, raw, f)
	case "venue":
		v, err = admCheckNewVenue(db, raw, f)
	case "date":
		v, err = admCheckNewDate(db, raw, f)
	case "start_time":
		v, err = admCheckNewTime("new_start")(db, raw, f)
	case "end_time":
		v, err = admCheckNewTime("new_end")(db, raw, f)
	case "end_date":
		v, err = admCheckNewEndDate(db, raw, f)
	}
	if err != nil || v == "" {
		return nil
	}
	f[key] = v
	return []string{"New " + admEditWords[what] + ": " + v + "."}
}

func admEndInPast(op opModel.Operations) bool {
	endDay := op.EventDate
	if op.EndDate != nil && *op.EndDate != "" {
		endDay = *op.EndDate
	}
	if op.EndTime == "" {
		return false
	}
	t, err := time.ParseInLocation("2006-01-02 15:04", endDay+" "+op.EndTime, timeutil.WAT)
	return err == nil && t.Before(time.Now())
}

func admEditWarnings(db *gorm.DB, f fields) []string {
	op, ok := readOperation(db, f["operation"])
	if !ok {
		return nil
	}
	var out []string
	if !admEditableStatus(op.Status) {
		out = append(out, "“"+op.Name+"” is "+statusWords(op.Status)+", so I will not be able to change it.")
		return out
	}
	cp := op
	if err := admApplyEdit(&cp, f); err != nil {
		return append(out, err.Error())
	}
	if op.Status == opModel.OperationStatusScheduled && (f["what"] == "date" || f["what"] == "start_time") && !opUsecase.WillBeScheduled(cp.EventDate, cp.StartTime) {
		out = append(out, "The new start time has already come, so it will be started automatically within a minute or so.")
	}
	if admEndInPast(cp) {
		out = append(out, "The new end is already in the past, so the system may end this operation straight away.")
	}
	if f["what"] == "date" || f["what"] == "start_time" || f["what"] == "end_time" || f["what"] == "end_date" {
		var n int64
		db.Table("special_role_assignments").Where("operation_id = ?", op.ID).Count(&n)
		if n > 0 {
			out = append(out, fmt.Sprintf("%s on the roster are not told about this change automatically. You can send them a broadcast.", peopleCount(int(n))))
		}
	}
	return out
}

func admEditSummary(db *gorm.DB, f fields) []string {
	op, ok := readOperation(db, f["operation"])
	name := opName(db, f["operation"])
	key := admEditKey[f["what"]]
	newV := f[key]
	if f["what"] == "date" {
		newV = prettyDate(newV)
	}
	if f["what"] == "end_date" && (newV == "" || newV == model.Skip) {
		newV = "none (a one-day operation)"
	} else if f["what"] == "end_date" {
		newV = prettyDate(newV)
	}
	line := "Change the " + admEditWords[f["what"]] + " of “" + name + "”"
	if ok {
		line += " from " + admCurrentValue(op, f["what"])
	}
	lines := []string{line + " to " + newV + ".", "Everything else about the operation, and whether it is scheduled or running, stays as it is."}
	return lines
}

func init() {
	choiceSynonyms["what"] = map[string][]string{
		"name":       {"name", "rename", "called"},
		"venue":      {"venue", "location", "place"},
		"date":       {"date", "day", "move", "postpone", "reschedule", "bring forward"},
		"start_time": {"start time", "starts", "start"},
		"end_time":   {"end time", "finish time", "ends"},
		"end_date":   {"last day", "end date"},
	}
	admRegister("adm-edit-operation", admEditWarnings)

	flows = append(flows, flowDef{
		ID: "adm-edit-operation", Title: "Change an operation's name, venue, date or times",
		Keywords: []string{"edit operation", "edit an operation", "edit the operation", "change the date of", "change the venue", "change the time", "change the time of", "change the start time", "change the end time", "rename operation", "rename the operation", "rename an operation", "move the operation", "postpone operation", "postpone the operation", "reschedule operation", "reschedule the operation", "change the name of the operation", "change operation details"},
		Fields: []fieldDef{
			{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?",
				Options: operationOptions(opModel.OperationStatusScheduled, opModel.OperationStatusActive),
				Match:   opOptionsMany(opModel.OperationStatusScheduled, opModel.OperationStatusActive),
				Why:     "Only an operation that is scheduled or running can be edited. One that has ended, been cancelled or archived is kept as a record."},
			{Key: "what", Kind: model.KindChoice, Prompt: "What do you want to change?", Options: admWhatOptions,
				Why: "I change one detail at a time so the summary is easy to check. You can change another straight afterwards."},
			{Key: "new_name", Kind: model.KindText, Prompt: "What should it be called now?", Check: admCheckNewName, When: admWhatIs("name")},
			{Key: "new_venue", Kind: model.KindText, Prompt: "What is the new venue?", Check: admCheckNewVenue, When: admWhatIs("venue")},
			{Key: "new_date", Kind: model.KindDate, Prompt: "What is the new start date? Type it (for example 12/10/2026) or tap a button.",
				Options: func(*gorm.DB, fields) []model.Option { return dateOptions() }, Check: admCheckNewDate, When: admWhatIs("date")},
			{Key: "new_start", Kind: model.KindTime, Prompt: "What time does it start now? (Nigerian time, for example 8:00 am)", Check: admCheckNewTime("new_start"), When: admWhatIs("start_time")},
			{Key: "new_end", Kind: model.KindTime, Prompt: "What time does it end now?", Check: admCheckNewTime("new_end"), When: admWhatIs("end_time")},
			{Key: "new_end_date", Kind: model.KindDate, Prompt: "What is the last day? Or tap the button to make it a one-day operation.", Optional: true, SkipLabel: "One day only (no last day)",
				Check: admCheckNewEndDate, When: admWhatIs("end_date")},
		},
		Pre:     admEditPre,
		Summary: admEditSummary,
		Explain: func(db *gorm.DB, f fields) []string {
			return []string{
				"I use the same checks as the Edit screen: a real date, times in the right shape, and an end that is not before the start.",
				"An operation that has ended, been cancelled or archived cannot be edited, and no two operations may share a name.",
				"Only the one detail changes; the status and the venue pin are left alone. A scheduled operation whose start moves gets its reminder again.",
			}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			oid, _ := num(f["operation"])
			op, ok := readOperation(db, f["operation"])
			if !ok {
				return result{}, errors.New("I could not find that operation")
			}
			if !admEditableStatus(op.Status) {
				return result{}, fmt.Errorf("“%s” is %s, so it can no longer be edited", op.Name, statusWords(op.Status))
			}
			if f["what"] == "name" {
				var n int64
				db.Model(&opModel.Operations{}).Where("LOWER(name) = ? AND id <> ?", strings.ToLower(f["new_name"]), oid).Count(&n)
				if n > 0 {
					return result{}, fmt.Errorf("an operation called “%s” already exists", f["new_name"])
				}
			}
			updates := op // existing values for everything else; Status "" would keep it, so be explicit
			updates.Status = ""
			updates.ClearVenueLocation = false
			updates.OperationalZoneId = nil
			updates.VenueLatitude, updates.VenueLongitude, updates.VenueRadiusM = nil, nil, nil
			if err := admApplyEdit(&updates, f); err != nil {
				return result{}, err
			}
			f["was_status"] = op.Status
			saved, err := opUsecase.UpdateOperation(oid, updates, actor)
			if err != nil {
				return result{}, err
			}
			return result{
				Messages: []string{"Done. The " + admEditWords[f["what"]] + " of “" + saved.Name + "” is now " + admCurrentValue(saved, f["what"]) + "."},
				Follow: []model.Option{
					{Value: "adm-edit-operation", Label: "Change something else on it", Flow: "adm-edit-operation", Fields: map[string]string{"operation": f["operation"]}},
					{Value: "send-broadcast", Label: "Tell its roster by broadcast", Flow: "send-broadcast", Fields: map[string]string{"audience": "operation", "operation": f["operation"]}},
				},
			}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			op, ok := readOperation(db, f["operation"])
			if !ok {
				return []string{"Problem: I cannot find that operation any more."}
			}
			want := f[admEditKey[f["what"]]]
			got := ""
			switch f["what"] {
			case "name":
				got = op.Name
			case "venue":
				got = op.Venue
			case "date":
				got = op.EventDate
			case "start_time":
				got = op.StartTime
			case "end_time":
				got = op.EndTime
			case "end_date":
				if op.EndDate != nil {
					got = *op.EndDate
				}
				if want == model.Skip {
					want = ""
				}
			}
			if got != want {
				return []string{"Problem: the saved " + admEditWords[f["what"]] + " of “" + op.Name + "” is " + admCurrentValue(op, f["what"]) + ", not what was asked."}
			}
			if was := f["was_status"]; was != "" && was != op.Status {
				return []string{"Problem: the status of “" + op.Name + "” changed from " + statusWords(was) + " to " + statusWords(op.Status) + " and should not have."}
			}
			return []string{"“" + op.Name + "”: " + admEditWords[f["what"]] + " is " + admCurrentValue(op, f["what"]) + ", and it is still " + statusWords(op.Status) + "."}
		},
	})
}

// ---------------------------------------------------------------- take a person off a roster

func admRemoveWarnings(db *gorm.DB, f fields) []string {
	oid, uid := admIDs(f)
	rows := admRows(db, oid, uid)
	who, op := personName(db, f["person"]), opName(db, f["operation"])
	if len(rows) == 0 {
		return []string{who + " is not on the roster of " + op + ", so nothing will change."}
	}
	var out []string
	picked, err := admPickRows(db, f, true)
	if err != nil {
		return []string{err.Error()}
	}
	for _, r := range picked {
		if r.IsLead {
			out = append(out, who+" is the team lead of "+roleLabel(string(r.Role))+"; that team will have no lead afterwards.")
		}
	}
	return out
}

func init() {
	admRegister("adm-remove-roster", admRemoveWarnings)
	flows = append(flows, flowDef{
		ID: "adm-remove-roster", Title: "Take a person off an operation's roster",
		Keywords: []string{"remove from roster", "remove from the roster", "off the roster", "off roster", "from the roster", "from roster", "take off the roster", "take off roster", "remove from operation", "take off operation", "take off the operation", "remove from the operation"},
		Fields: []fieldDef{
			{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation's roster?", Options: operationOptions(), Match: opOptionsMany(),
				Why: "Taking someone off a roster is allowed on any operation, even one that has ended, so old rosters can be tidied."},
			{Key: "person", Kind: model.KindPerson, Prompt: "Who should come off the roster? Type a name to search."},
			{Key: "role", Kind: model.KindChoice, Prompt: "They are on more than one team of this operation. Which one?", Options: admTeamOptions(true), When: admManyTeams,
				Why: "A person can be on several teams of one operation, so I need to know which entry to remove."},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			who, op := personName(db, f["person"]), opName(db, f["operation"])
			picked, err := admPickRows(db, f, true)
			if err != nil {
				return []string{"Take " + who + " off the roster of " + op + "."}
			}
			var teams []string
			for _, r := range picked {
				teams = append(teams, roleLabel(string(r.Role)))
			}
			return []string{
				"Take " + who + " off the roster of " + op + " (" + joinNames(teams) + ").",
				"They are told they were removed, and the operation's Gideon is told too.",
				"This only removes their place on this operation. Their account and records stay.",
			}
		},
		Explain: func(db *gorm.DB, f fields) []string {
			return []string{"This is the same action as removing a person on the Roster screen, so the same notices go out and it is written to the audit log.", "Nothing is deleted except the roster entry itself; you can add them back at any time."}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			picked, err := admPickRows(db, f, true)
			if err != nil {
				return result{}, err
			}
			who, op := personName(db, f["person"]), opName(db, f["operation"])
			var done []string
			for _, r := range picked {
				if err := srUsecase.DeleteSpecialRoleAssignment(r.ID, actor); err != nil {
					return result{}, partial(done, fmt.Errorf("could not take %s off %s: %w", who, roleLabel(string(r.Role)), err))
				}
				done = append(done, who+" was taken off "+roleLabel(string(r.Role))+" on "+op)
			}
			return result{
				Messages: []string{"Done. " + joinNames(done) + ". They were told."},
				Follow:   []model.Option{{Value: "adm-remove-roster", Label: "Take someone else off the same roster", Flow: "adm-remove-roster", Fields: map[string]string{"operation": f["operation"]}}},
			}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			oid, uid := admIDs(f)
			left := admRows(db, oid, uid)
			who, op := personName(db, f["person"]), opName(db, f["operation"])
			if f["role"] == "" || f["role"] == model.Skip || f["role"] == "all" {
				if len(left) > 0 {
					return []string{"Problem: " + who + " is still on the roster of " + op + "."}
				}
				return []string{who + " is no longer on the roster of " + op + "."}
			}
			for _, r := range left {
				if string(r.Role) == f["role"] {
					return []string{"Problem: " + who + " is still on " + roleLabel(f["role"]) + " of " + op + "."}
				}
			}
			return []string{who + " is no longer on " + roleLabel(f["role"]) + " of " + op + "."}
		},
	})
}

// ---------------------------------------------------------------- make or stop a team lead

func admLeadWarnings(db *gorm.DB, f fields) []string {
	oid, _ := admIDs(f)
	picked, err := admPickRows(db, f, false)
	who := personName(db, f["person"])
	if err != nil {
		return []string{err.Error()}
	}
	r := picked[0]
	if f["lead_action"] == "stop" {
		if !r.IsLead {
			return []string{who + " is not the team lead of " + roleLabel(string(r.Role)) + ", so nothing will change."}
		}
		return []string{"After this " + roleLabel(string(r.Role)) + " has no team lead until you choose one."}
	}
	if r.IsLead {
		return []string{who + " is already the team lead of " + roleLabel(string(r.Role)) + ", so nothing will change."}
	}
	var cur []struct{ Firstname, Lastname string }
	db.Raw(`SELECT u.firstname AS firstname, u.lastname AS lastname FROM special_role_assignments s JOIN users u ON u.id = s.user_id
		WHERE s.operation_id = ? AND s.role = ? AND s.is_lead = ? AND s.id <> ?`, oid, string(r.Role), true, r.ID).Scan(&cur)
	var out []string
	for _, c := range cur {
		out = append(out, strings.TrimSpace(c.Firstname+" "+c.Lastname)+" is the current "+roleLabel(string(r.Role))+" team lead and will stop being lead.")
	}
	if op, ok := readOperation(db, f["operation"]); ok && !admEditableStatus(op.Status) {
		out = append(out, "“"+op.Name+"” is "+statusWords(op.Status)+", so a new team lead cannot be named.")
	}
	return out
}

func init() {
	choiceSynonyms["lead_action"] = map[string][]string{
		"make": {"make", "promote", "appoint", "new team lead"},
		"stop": {"stop", "remove", "no longer", "step down", "demote", "unset", "take away"},
	}
	admRegister("adm-team-lead", admLeadWarnings)
	flows = append(flows, flowDef{
		ID: "adm-team-lead", Title: "Make someone a team lead, or stop them being one",
		Keywords: []string{"stop being team lead", "being team lead", "being a team lead", "stepping down","no longer team lead", "remove team lead", "remove as team lead", "demote team lead", "step down as team lead", "unset team lead", "take away team lead", "promote", "appoint team lead", "new team lead", "change team lead", "replace team lead"},
		Fields: []fieldDef{
			{Key: "lead_action", Kind: model.KindChoice, Prompt: "What should happen?", Options: fixedOptions(
				model.Option{Value: "make", Label: "Make them team lead of their team"},
				model.Option{Value: "stop", Label: "Stop them being team lead"}),
				Why: "A team lead belongs to one team of one operation. Making a new lead takes the place of the old one."},
			{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled), Match: opOptionsMany(opModel.OperationStatusActive, opModel.OperationStatusScheduled)},
			{Key: "person", Kind: model.KindPerson, Prompt: "Who? They must already be on the operation's roster. Type a name to search."},
			{Key: "role", Kind: model.KindChoice, Prompt: "They are on more than one team of this operation. Which team?", Options: admTeamOptions(false), When: admManyTeams},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			who, op := personName(db, f["person"]), opName(db, f["operation"])
			team := "their team"
			if picked, err := admPickRows(db, f, false); err == nil {
				team = roleLabel(string(picked[0].Role))
			}
			if f["lead_action"] == "stop" {
				return []string{who + " stops being the team lead of " + team + " on " + op + ".", "They stay on the roster as an ordinary member. They are told, and so is the Gideon."}
			}
			return []string{who + " becomes the team lead of " + team + " on " + op + ".", "Any current lead of that team stops being lead. They are told, and so is the Gideon."}
		},
		Explain: func(db *gorm.DB, f fields) []string {
			return []string{"This is the same as the team-lead switch on the Roster screen, so the same notices and audit lines apply.", "There is one lead per team per operation."}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			picked, err := admPickRows(db, f, false)
			if err != nil {
				return result{}, err
			}
			r := picked[0]
			who, team, op := personName(db, f["person"]), roleLabel(string(r.Role)), opName(db, f["operation"])
			if f["lead_action"] == "stop" {
				if !r.IsLead {
					return result{}, fmt.Errorf("%s is not the team lead of %s", who, team)
				}
				if err := srUsecase.UnsetRosterLead(r.ID, actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + who + " is no longer the team lead of " + team + " on " + op + "."}}, nil
			}
			if r.IsLead {
				return result{}, fmt.Errorf("%s is already the team lead of %s", who, team)
			}
			if _, err := srUsecase.SetRosterLead(r.ID, actor); err != nil {
				return result{}, err
			}
			return result{Messages: []string{"Done. " + who + " is now the team lead of " + team + " on " + op + "."}}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			picked, err := admPickRows(db, f, false)
			if err != nil {
				return []string{"Problem: " + err.Error()}
			}
			r := picked[0]
			who, team := personName(db, f["person"]), roleLabel(string(r.Role))
			var leads int64
			db.Table("special_role_assignments").Where("operation_id = ? AND role = ? AND is_lead = ?", r.OperationID, string(r.Role), true).Count(&leads)
			if f["lead_action"] == "stop" {
				if r.IsLead {
					return []string{"Problem: " + who + " still shows as team lead of " + team + "."}
				}
				return []string{who + " is no longer team lead of " + team + "; that team now has " + peopleCountLeads(int(leads)) + "."}
			}
			if !r.IsLead {
				return []string{"Problem: " + who + " does not show as team lead of " + team + "."}
			}
			if leads != 1 {
				return []string{fmt.Sprintf("Problem: %s now has %d team leads and should have one.", team, leads)}
			}
			return []string{who + " is the one team lead of " + team + "."}
		},
	})
}

func peopleCountLeads(n int) string {
	if n == 0 {
		return "no team lead"
	}
	if n == 1 {
		return "1 team lead"
	}
	return fmt.Sprintf("%d team leads", n)
}

// ---------------------------------------------------------------- who is on a roster (look-up)

func admLookupRoster(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := admOnly(actor); err != nil {
		return result{}, err
	}
	oid, _ := num(f["operation"])
	var rows []struct {
		Role      string
		IsLead    bool
		Firstname string
		Lastname  string
	}
	db.Raw(`SELECT s.role AS role, s.is_lead AS is_lead, u.firstname AS firstname, u.lastname AS lastname
		FROM special_role_assignments s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
		WHERE s.operation_id = ? ORDER BY s.role ASC, s.is_lead DESC, u.firstname ASC`, oid).Scan(&rows)
	name := opName(db, f["operation"])
	var g struct{ Firstname, Lastname string }
	db.Raw(`SELECT u.firstname AS firstname, u.lastname AS lastname FROM operations o JOIN users u ON u.id = o.gideon_id WHERE o.id = ?`, oid).Scan(&g)
	gideon := strings.TrimSpace(g.Firstname + " " + g.Lastname)
	if len(rows) == 0 {
		msg := name + " has nobody on its roster yet."
		if gideon != "" {
			msg += " Its Gideon is " + gideon + "."
		}
		return result{Messages: []string{msg}}, nil
	}
	const maxNames = 40
	order := []string{}
	byRole := map[string][]string{}
	shownCount := 0
	for _, r := range rows {
		if shownCount >= maxNames {
			break
		}
		if _, seen := byRole[r.Role]; !seen {
			order = append(order, r.Role)
		}
		n := strings.TrimSpace(r.Firstname + " " + r.Lastname)
		if r.IsLead {
			n += " (lead)"
		}
		byRole[r.Role] = append(byRole[r.Role], n)
		shownCount++
	}
	msgs := []string{fmt.Sprintf("%s has %d on its roster:", name, len(rows))}
	if len(rows) == 1 {
		msgs[0] = name + " has 1 person on its roster:"
	} else {
		msgs[0] = fmt.Sprintf("%s has %s on its roster:", name, peopleCount(len(rows)))
	}
	for _, role := range order {
		msgs = append(msgs, "• "+roleLabel(role)+": "+strings.Join(byRole[role], ", "))
	}
	if len(rows) > maxNames {
		msgs = append(msgs, fmt.Sprintf("…and %d more not shown.", len(rows)-maxNames))
	}
	if gideon != "" {
		msgs = append(msgs, "Gideon: "+gideon)
	}
	return result{Messages: msgs}, nil
}

func init() {
	flows = append(flows, flowDef{
		ID: "adm-who-is-on-roster", Title: "Who is on an operation's roster, by name?",
		Keywords: []string{"who is on the roster of", "who is on the roster for", "who is on the roster", "who is on", "names on the roster", "names on roster", "roster names", "list the roster", "list roster", "show the roster", "show roster", "who exactly is on"},
		Fields: []fieldDef{
			{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(), Match: opOptionsMany()},
		},
		Lookup: admLookupRoster,
	})
}
