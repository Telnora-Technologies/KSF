package usecase

// More look-ups: questions the Admin can ask about the live data. All are read-only. They are
// written as ordinary flows, so a sentence ("incidents on Ops Michael this week") fills in their
// questions and they answer straight away; opened from the menu they ask what they need.

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

// opOptionsMany lists up to 100 operations of any of the statuses, for matching a typed name (the
// buttons shown to the Admin stay short).
func opOptionsMany(statuses ...string) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		var rows []struct {
			ID        uint
			Name      string
			Status    string
			EventDate string
		}
		q := db.Table("operations").Select("id, name, status, event_date").Order("id DESC").Limit(100)
		if len(statuses) > 0 {
			q = q.Where("status IN ?", statuses)
		}
		q.Scan(&rows)
		out := make([]model.Option, 0, len(rows))
		for _, r := range rows {
			out = append(out, model.Option{
				Value: idText(r.ID),
				Label: fmt.Sprintf("%s (%s, %s)", r.Name, statusWords(r.Status), r.EventDate),
			})
		}
		return out
	}
}

func fixedOptions(opts ...model.Option) func(*gorm.DB, fields) []model.Option {
	return func(*gorm.DB, fields) []model.Option { return opts }
}

var periodOptions = []model.Option{
	{Value: "today", Label: "Today"},
	{Value: "yesterday", Label: "Yesterday"},
	{Value: "week", Label: "The last 7 days"},
	{Value: "month", Label: "The last 30 days"},
}

func init() {
	for k, v := range map[string][]string{
		"today":     {"today", "todays", "this morning", "tonight"},
		"yesterday": {"yesterday"},
		"week":      {"this week", "week", "weekly", "past week", "last week", "last 7 days", "seven days"},
		"month":     {"this month", "month", "monthly", "last month", "past month", "last 30 days", "thirty days"},
	} {
		if choiceSynonyms["period"] == nil {
			choiceSynonyms["period"] = map[string][]string{}
		}
		choiceSynonyms["period"][k] = v
	}
	choiceSynonyms["which"] = map[string][]string{
		"running":   {"running", "active", "live", "current", "right now", "on now"},
		"scheduled": {"scheduled", "upcoming", "coming", "future", "next", "soon", "planned", "waiting"},
		"ended":     {"ended", "finished", "completed", "past", "previous", "old", "history"},
		"all":       {"all", "every", "everything"},
	}
}

// periodRange turns a period choice into a time range (Nigerian days) and words for it.
func periodRange(p string) (from, to time.Time, label string) {
	now := time.Now().In(timeutil.WAT)
	midnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, timeutil.WAT)
	to = now.Add(time.Minute)
	switch p {
	case "yesterday":
		return midnight.AddDate(0, 0, -1), midnight, "yesterday"
	case "week":
		return midnight.AddDate(0, 0, -6), to, "in the last 7 days"
	case "month":
		return midnight.AddDate(0, 0, -29), to, "in the last 30 days"
	}
	return midnight, to, "today"
}

func moreLookupFlows() []flowDef {
	allOps := opOptionsMany()
	return []flowDef{
		{
			ID: "incidents-summary", Title: "Incidents: counts and what is open",
			Keywords: []string{"incidents", "incident summary", "incidents today", "how many incidents", "serious incidents", "open incidents", "most incidents", "incident count", "incident report", "incidents by operation", "which operation had the most incidents"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation? (or all of them)", Optional: true, SkipLabel: "All operations", Default: model.Skip,
					Options: operationOptions(), Match: allOps},
				{Key: "period", Kind: model.KindChoice, Prompt: "For which period?", Default: "today", Options: fixedOptions(periodOptions...)},
			},
			Lookup: lookupIncidents,
		},
		{
			ID: "overdue-routine", Title: "Who has not sent a routine check today?",
			Keywords: []string{"who hasnt sent a routine check", "who has not sent a routine check", "routine check overdue", "missing routine check", "who hasnt sent", "who has not sent", "no routine check", "overdue routine", "routine checks missing", "who has not checked in with a routine check"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive)},
				roleFilterField(),
			},
			Lookup: lookupOverdueRoutine,
		},
		{
			ID: "team-leads", Title: "Who leads each team?",
			Keywords: []string{"team leads", "who are the team leads", "who leads", "who is the lead", "who leads what", "team leaders", "leads of", "who are the leads", "list team leads"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation? (or all running and scheduled ones)", Optional: true, SkipLabel: "All operations", Default: model.Skip,
					Options: operationOptions(opModel.OperationStatusActive, opModel.OperationStatusScheduled), Match: opOptionsMany(opModel.OperationStatusActive, opModel.OperationStatusScheduled)},
			},
			Lookup: lookupTeamLeads,
		},
		{
			ID: "list-operations", Title: "Which operations are running, coming up or ended?",
			Keywords: []string{"which operations", "list operations", "show operations", "operations running", "running operations", "upcoming operations", "scheduled operations", "what operations", "all operations", "operations list", "ended operations", "operations coming up", "active operations", "live operations"},
			Fields: []fieldDef{
				{Key: "which", Kind: model.KindChoice, Prompt: "Which ones?", Default: "running", Options: fixedOptions(
					model.Option{Value: "running", Label: "Running now"},
					model.Option{Value: "scheduled", Label: "Scheduled (coming up)"},
					model.Option{Value: "ended", Label: "Ended recently"},
					model.Option{Value: "all", Label: "All of them"},
				)},
			},
			Lookup: lookupListOperations,
		},
		{
			ID: "checkins-by-team", Title: "Check-ins by team",
			Keywords: []string{"check ins by team", "checkins by team", "team check in", "which team has", "check in by team", "team attendance", "attendance by team", "check in per team", "team checkins", "which team is missing"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: operationOptions(opModel.OperationStatusActive)},
				roleFilterField(),
			},
			Lookup: lookupCheckinsByTeam,
		},
		{
			ID: "person-info", Title: "Tell me about a person",
			Keywords: []string{"tell me about", "who is", "information about", "info about", "details of", "profile of", "about person", "everything about", "what is the status of"},
			Fields: []fieldDef{
				{Key: "person", Kind: model.KindPerson, Prompt: "Who? Type a name to search."},
			},
			Lookup: lookupPersonInfo,
		},
		{
			ID: "recent-activity", Title: "What changed recently?",
			Keywords: []string{"recent activity", "what changed", "what happened recently", "latest changes", "audit log", "recent changes", "what did i do", "last actions", "recent actions", "activity log"},
			Lookup:   lookupRecentActivity,
		},
	}
}

// ---------------------------------------------------------------- incidents

func lookupIncidents(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	from, to, label := periodRange(f["period"])
	var oid uint
	if f["operation"] != model.Skip && f["operation"] != "" {
		oid, _ = num(f["operation"])
	}
	var rows []struct {
		Title       string
		Type        string
		Severity    string
		Status      string
		OperationID *uint
		CreatedAt   time.Time
	}
	q := db.Table("incidents").
		Select("title, type, severity, status, operation_id, created_at").
		Where("archived = ? AND created_at >= ? AND created_at < ?", false, from, to).
		Order("created_at DESC").Limit(2000)
	if oid != 0 {
		q = q.Where("operation_id = ?", oid)
	}
	if err := q.Scan(&rows).Error; err != nil {
		return result{}, err
	}
	where := ""
	if oid != 0 {
		where = " on " + opName(db, f["operation"])
	}
	if len(rows) == 0 {
		return result{Messages: []string{fmt.Sprintf("No incidents%s %s.", where, label)}}, nil
	}

	bySeverity := map[string]int{}
	byStatus := map[string]int{}
	byOp := map[uint]int{}
	open := 0
	for _, r := range rows {
		bySeverity[strings.ToLower(strings.TrimSpace(r.Severity))]++
		st := strings.ToLower(strings.TrimSpace(r.Status))
		byStatus[st]++
		if st == "open" || st == "in progress" {
			open++
		}
		if r.OperationID != nil {
			byOp[*r.OperationID]++
		} else {
			byOp[0]++
		}
	}
	msgs := []string{fmt.Sprintf("%d incident(s)%s %s, %d still open.", len(rows), where, label, open)}
	if line := countsLine("By severity", bySeverity, []string{"critical", "high", "medium", "low"}); line != "" {
		msgs = append(msgs, line)
	}
	if line := countsLine("By status", byStatus, nil); line != "" {
		msgs = append(msgs, line)
	}

	if oid == 0 && len(byOp) > 0 {
		type kv struct {
			id uint
			n  int
		}
		var ranked []kv
		for id, n := range byOp {
			ranked = append(ranked, kv{id, n})
		}
		sort.Slice(ranked, func(i, j int) bool {
			if ranked[i].n != ranked[j].n {
				return ranked[i].n > ranked[j].n
			}
			return ranked[i].id < ranked[j].id
		})
		msgs = append(msgs, "By operation:")
		for i, r := range ranked {
			if i >= 8 {
				break
			}
			name := "No operation"
			if r.id != 0 {
				name = opName(db, idText(r.id))
			}
			msgs = append(msgs, fmt.Sprintf("• %s: %d", name, r.n))
		}
	}

	var openLines []string
	for _, r := range rows {
		st := strings.ToLower(strings.TrimSpace(r.Status))
		if st != "open" && st != "in progress" {
			continue
		}
		title := strings.TrimSpace(r.Title)
		if title == "" {
			title = r.Type
		}
		openLines = append(openLines, fmt.Sprintf("• %s, %s (%s, %s)", r.CreatedAt.In(timeutil.WAT).Format("Mon 3:04 pm"), title, strings.ToLower(r.Severity), strings.ToLower(r.Status)))
	}
	if len(openLines) > 0 {
		msgs = append(msgs, "Still open:")
		msgs = append(msgs, capLines(openLines, 8)...)
	}
	return result{Messages: msgs}, nil
}

// countsLine writes "By severity: critical 2, high 3". Words in order come first; the rest follow.
func countsLine(title string, counts map[string]int, order []string) string {
	if len(counts) == 0 {
		return ""
	}
	var parts []string
	seen := map[string]bool{}
	for _, k := range order {
		if n := counts[k]; n > 0 {
			parts = append(parts, fmt.Sprintf("%s %d", k, n))
			seen[k] = true
		}
	}
	var rest []string
	for k := range counts {
		if !seen[k] {
			rest = append(rest, k)
		}
	}
	sort.Strings(rest)
	for _, k := range rest {
		name := k
		if name == "" {
			name = "not set"
		}
		parts = append(parts, fmt.Sprintf("%s %d", name, counts[k]))
	}
	return title + ": " + strings.Join(parts, ", ") + "."
}

// ---------------------------------------------------------------- routine checks

func lookupOverdueRoutine(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	oid, _ := num(f["operation"])
	today := attendanceModel.DayKey(time.Now())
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
	if len(roster) == 0 {
		return result{Messages: []string{name + " has nobody on its roster yet."}}, nil
	}
	var sent []uint
	db.Table("routine_checks").Where("operation_id = ? AND day = ?", oid, today).Distinct().Pluck("user_id", &sent)
	did := map[uint]bool{}
	for _, id := range sent {
		did[id] = true
	}
	var missing []string
	for _, p := range roster {
		if !did[p.ID] {
			missing = append(missing, strings.TrimSpace(p.Firstname+" "+p.Lastname))
		}
	}
	head := fmt.Sprintf("On %s today: %d of %s on the roster have sent a routine check.", name, len(roster)-len(missing), peopleCount(len(roster)))
	if len(missing) == 0 {
		return result{Messages: []string{head, "Everybody has sent one."}}, nil
	}
	return result{Messages: []string{head, "Not yet: " + strings.Join(capLines(missing, 30), ", ") + "."}, Follow: []model.Option{
		{Value: "ask-rc-" + f["operation"], Label: "Ask everyone for a routine check", Flow: "ask-routine-check", Fields: map[string]string{"operation": f["operation"]}},
	}}, nil
}

// ---------------------------------------------------------------- team leads

func lookupTeamLeads(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	var ops []struct {
		ID       uint
		Name     string
		Status   string
		Gideon   string
		GideonID uint
	}
	q := db.Table("operations").Select("operations.id AS id, operations.name AS name, operations.status AS status, operations.gideon_id AS gideon_id").
		Where("operations.status IN ?", []string{opModel.OperationStatusActive, opModel.OperationStatusScheduled}).Order("operations.id DESC").Limit(25)
	if f["operation"] != model.Skip && f["operation"] != "" {
		oid, _ := num(f["operation"])
		q = q.Where("operations.id = ?", oid)
	}
	q.Scan(&ops)
	if len(ops) == 0 {
		return result{Messages: []string{"There are no running or scheduled operations."}}, nil
	}
	var msgs []string
	for _, op := range ops {
		var rows []struct {
			Role      string
			IsLead    bool
			Firstname string
			Lastname  string
		}
		db.Raw(`SELECT s.role AS role, s.is_lead AS is_lead, u.firstname AS firstname, u.lastname AS lastname
			FROM special_role_assignments s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
			WHERE s.operation_id = ? ORDER BY s.role`, op.ID).Scan(&rows)
		leadOf := map[string]string{}
		teams := map[string]bool{}
		for _, r := range rows {
			teams[r.Role] = true
			if r.IsLead {
				leadOf[r.Role] = strings.TrimSpace(r.Firstname + " " + r.Lastname)
			}
		}
		head := fmt.Sprintf("%s (%s):", op.Name, statusWords(op.Status))
		if op.GideonID != 0 {
			var g struct{ Firstname, Lastname string }
			db.Raw(`SELECT firstname AS firstname, lastname AS lastname FROM users WHERE id = ?`, op.GideonID).Scan(&g)
			head += " Gideon " + strings.TrimSpace(g.Firstname+" "+g.Lastname)
		} else {
			head += " no Gideon yet"
		}
		msgs = append(msgs, head)
		if len(teams) == 0 {
			msgs = append(msgs, "• nobody on the roster yet")
			continue
		}
		var roles []string
		for r := range teams {
			roles = append(roles, r)
		}
		sort.Strings(roles)
		for _, r := range roles {
			if l := leadOf[r]; l != "" {
				msgs = append(msgs, fmt.Sprintf("• %s: %s", roleLabel(r), l))
			} else {
				msgs = append(msgs, fmt.Sprintf("• %s: no team lead yet", roleLabel(r)))
			}
		}
	}
	return result{Messages: capLines(msgs, 60)}, nil
}

// ---------------------------------------------------------------- operations

func lookupListOperations(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	var statuses []string
	title := ""
	switch f["which"] {
	case "scheduled":
		statuses, title = []string{opModel.OperationStatusScheduled}, "Scheduled operations"
	case "ended":
		statuses, title = []string{opModel.OperationStatusCompleted}, "Operations that ended recently"
	case "all":
		statuses, title = nil, "Operations"
	default:
		statuses, title = []string{opModel.OperationStatusActive}, "Running operations"
	}
	var rows []struct {
		ID        uint
		Name      string
		Status    string
		EventDate string
		StartTime string
		EndTime   string
		GideonID  uint
		Gideon    string
		Roster    int64
	}
	q := db.Table("operations").Select("operations.id AS id, operations.name AS name, operations.status AS status, operations.event_date AS event_date, operations.start_time AS start_time, operations.end_time AS end_time, operations.gideon_id AS gideon_id").
		Order("operations.event_date DESC, operations.id DESC").Limit(20)
	if len(statuses) > 0 {
		q = q.Where("operations.status IN ?", statuses)
	}
	q.Scan(&rows)
	if len(rows) == 0 {
		return result{Messages: []string{"There are no " + strings.ToLower(title) + "."}}, nil
	}
	if f["which"] == "scheduled" {
		sort.Slice(rows, func(i, j int) bool {
			if rows[i].EventDate != rows[j].EventDate {
				return rows[i].EventDate < rows[j].EventDate
			}
			return rows[i].StartTime < rows[j].StartTime
		})
	}
	lines := make([]string, 0, len(rows))
	for _, r := range rows {
		db.Table("special_role_assignments").Where("operation_id = ?", r.ID).Distinct("user_id").Count(&r.Roster)
		who := "no Gideon"
		if r.GideonID != 0 {
			var g struct{ Firstname, Lastname string }
			db.Raw(`SELECT firstname AS firstname, lastname AS lastname FROM users WHERE id = ?`, r.GideonID).Scan(&g)
			who = "Gideon " + strings.TrimSpace(g.Firstname+" "+g.Lastname)
		}
		when := prettyDate(r.EventDate)
		if r.StartTime != "" {
			when += ", " + r.StartTime
			if r.EndTime != "" {
				when += " to " + r.EndTime
			}
		}
		state := ""
		if f["which"] == "all" {
			state = " [" + statusWords(r.Status) + "]"
		}
		lines = append(lines, fmt.Sprintf("• %s%s: %s; %s; %s on the roster", r.Name, state, when, who, peopleCount(int(r.Roster))))
	}
	return result{Messages: append([]string{fmt.Sprintf("%s (%d):", title, len(rows))}, capLines(lines, 20)...)}, nil
}

// ---------------------------------------------------------------- check-ins by team

func lookupCheckinsByTeam(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	oid, _ := num(f["operation"])
	var roster []struct {
		UserID uint
		Role   string
	}
	role := roleFilter(f)
	db.Raw(`SELECT DISTINCT s.user_id AS user_id, s.role AS role FROM special_role_assignments s
		JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL WHERE s.operation_id = ? AND (? = '' OR s.role = ?)`, oid, role, role).Scan(&roster)
	name := opName(db, f["operation"])
	if len(roster) == 0 {
		return result{Messages: []string{name + " has nobody on its roster yet."}}, nil
	}
	var in []uint
	db.Table("attendances").Where("operation_id = ?", oid).Distinct().Pluck("user_id", &in)
	checked := map[uint]bool{}
	for _, id := range in {
		checked[id] = true
	}
	type tally struct{ total, in int }
	teams := map[string]*tally{}
	for _, r := range roster {
		t := teams[r.Role]
		if t == nil {
			t = &tally{}
			teams[r.Role] = t
		}
		t.total++
		if checked[r.UserID] {
			t.in++
		}
	}
	var roles []string
	for r := range teams {
		roles = append(roles, r)
	}
	sort.Slice(roles, func(i, j int) bool {
		a, b := teams[roles[i]], teams[roles[j]]
		missingA, missingB := a.total-a.in, b.total-b.in
		if missingA != missingB {
			return missingA > missingB
		}
		return roles[i] < roles[j]
	})
	msgs := []string{fmt.Sprintf("Check-ins on %s, team by team (most missing first):", name)}
	for _, r := range roles {
		t := teams[r]
		msgs = append(msgs, fmt.Sprintf("• %s: %d of %d checked in", roleLabel(r), t.in, t.total))
	}
	return result{Messages: msgs, Follow: []model.Option{
		{Value: "who-" + f["operation"], Label: "Who exactly has not checked in", Flow: "who-checked-in", Fields: map[string]string{"operation": f["operation"]}},
	}}, nil
}

// ---------------------------------------------------------------- a person

func lookupPersonInfo(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	id, _ := num(f["person"])
	var u struct {
		Firstname string
		Lastname  string
		UserName  string
		Status    string
		Contact   string
		LastLogin *time.Time
	}
	if err := db.Table("users").Select("firstname, lastname, user_name, status, contact, last_login").Where("id = ? AND deleted_at IS NULL", id).Scan(&u).Error; err != nil || u.UserName == "" {
		return result{Messages: []string{"I could not find that person."}}, nil
	}
	name := strings.TrimSpace(u.Firstname + " " + u.Lastname)
	msgs := []string{fmt.Sprintf("%s (%s), account %s.", name, u.UserName, strings.ToLower(u.Status))}
	if u.Contact != "" && u.Contact != "000" {
		msgs = append(msgs, "Phone: "+u.Contact)
	}
	if u.LastLogin != nil {
		msgs = append(msgs, "Last signed in: "+u.LastLogin.In(timeutil.WAT).Format("Mon 2 Jan, 3:04 pm")+" (Nigerian time).")
	} else {
		msgs = append(msgs, "Has not signed in yet.")
	}
	var roles []string
	db.Table("user_roles").Select("roles.name").Joins("JOIN roles ON roles.id = user_roles.role_id").Where("user_roles.user_id = ?", id).Pluck("roles.name", &roles)
	if len(roles) > 0 {
		labels := make([]string, 0, len(roles))
		for _, r := range roles {
			labels = append(labels, roleLabel(string(r)))
		}
		msgs = append(msgs, "Account roles: "+strings.Join(labels, ", ")+".")
	}

	var ons []struct {
		Name   string
		Status string
		Role   string
		IsLead bool
		OpID   uint
	}
	db.Raw(`SELECT o.id AS op_id, o.name AS name, o.status AS status, s.role AS role, s.is_lead AS is_lead
		FROM special_role_assignments s JOIN operations o ON o.id = s.operation_id
		WHERE s.user_id = ? AND o.status IN ? ORDER BY o.id DESC`, id, []string{opModel.OperationStatusActive, opModel.OperationStatusScheduled}).Scan(&ons)
	var gid []struct {
		ID     uint
		Name   string
		Status string
	}
	db.Raw(`SELECT id AS id, name AS name, status AS status FROM operations WHERE gideon_id = ? AND status IN ?`, id, []string{opModel.OperationStatusActive, opModel.OperationStatusScheduled}).Scan(&gid)
	for _, g := range gid {
		msgs = append(msgs, fmt.Sprintf("• Gideon of %s (%s).", g.Name, statusWords(g.Status)))
	}
	for _, o := range ons {
		line := fmt.Sprintf("• %s on %s (%s)", roleLabel(o.Role), o.Name, statusWords(o.Status))
		if o.IsLead {
			line += ", team lead"
		}
		msgs = append(msgs, line+".")
	}
	if len(ons) == 0 && len(gid) == 0 {
		msgs = append(msgs, "Not on any running or scheduled operation.")
	}

	var att []struct {
		OperationID uint
		CheckedInAt time.Time
	}
	db.Raw(`SELECT operation_id AS operation_id, checked_in_at AS checked_in_at FROM attendances a WHERE a.user_id = ? AND a.operation_id IN (SELECT id FROM operations WHERE status = ?) ORDER BY checked_in_at DESC LIMIT 3`, id, "active").Scan(&att)
	for _, a := range att {
		msgs = append(msgs, fmt.Sprintf("Checked in %s on %s.", whenText(a.CheckedInAt), opName(db, idText(a.OperationID))))
	}
	if len(att) == 0 && (len(ons) > 0 || len(gid) > 0) {
		msgs = append(msgs, "Has not checked in yet for the running operation.")
	}
	return result{Messages: msgs, Follow: []model.Option{
		{Value: "where-" + f["person"], Label: "Where is " + name + "?", Flow: "where-is", Fields: map[string]string{"name": name}},
		{Value: "reset-" + f["person"], Label: "Reset " + name + "'s password", Flow: "reset-password", Fields: map[string]string{"person": f["person"]}},
	}}, nil
}

// ---------------------------------------------------------------- recent activity

func lookupRecentActivity(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	var rows []struct {
		CreatedAt time.Time
		Action    string
		Details   string
		Firstname string
		Lastname  string
	}
	db.Table("audits").
		Select("audits.created_at AS created_at, audits.action AS action, audits.details AS details, users.firstname AS firstname, users.lastname AS lastname").
		Joins("LEFT JOIN users ON users.id = audits.user_id").
		Where("audits.action <> ?", "secretariat").
		Order("audits.id DESC").Limit(12).Scan(&rows)
	if len(rows) == 0 {
		return result{Messages: []string{"Nothing has been recorded yet."}}, nil
	}
	lines := make([]string, 0, len(rows))
	for _, r := range rows {
		text := strings.TrimSpace(r.Details)
		if text == "" {
			text = r.Action
		}
		if rs := []rune(text); len(rs) > 120 {
			text = string(rs[:120]) + "…"
		}
		who := strings.TrimSpace(r.Firstname + " " + r.Lastname)
		if who == "" {
			who = "someone"
		}
		lines = append(lines, fmt.Sprintf("• %s, %s: %s", r.CreatedAt.In(timeutil.WAT).Format("Mon 2 Jan 3:04 pm"), who, text))
	}
	return result{Messages: append([]string{"The latest recorded actions (Nigerian time):"}, lines...)}, nil
}

// roleFilterField is the optional "only this team" filter of a roster look-up. It is never asked:
// it is filled by a sentence ("traffic only") or by what the conversation settled.
func roleFilterField() fieldDef {
	opts := func(*gorm.DB, fields) []model.Option {
		out := make([]model.Option, 0, len(userModel.RosterGrantedRoles))
		for _, r := range userModel.RosterGrantedRoles {
			out = append(out, model.Option{Value: string(r), Label: roleLabel(string(r))})
		}
		return out
	}
	return fieldDef{Key: "role", Kind: model.KindChoice, Prompt: "Which team?", Silent: true, Options: opts}
}

// roleFilter is the team the answer is limited to ("" for everyone).
func roleFilter(f fields) string {
	if v := f["role"]; v != "" && v != model.Skip {
		return v
	}
	return ""
}

// teamSuffix writes " (Traffic Unit team)" after an operation's name when a team filter is on.
func teamSuffix(role string) string {
	if role == "" {
		return ""
	}
	return " (" + roleLabel(role) + " team)"
}
